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
    location: { origin: 'http://localhost:5174', pathname: '/analytics', search: '' },
  },
  configurable: true,
});

import { RevenuePerformanceChart } from '@/components/finance/RevenuePerformanceChart';
import { SellingGstCharts } from '@/components/finance/SellingGstCharts';
import {
  computeCategoryPerformance,
  computeGstComposition,
  computePaymentPerformance,
  computePercentOfTotal,
  computeProductRankings,
  escapeCsvFormulaSafe,
  filterAndSortLedgerOrders,
  isValidCustomDateRange,
} from '@/components/finance/financeDisplayHelpers';
import { buildDevSellingGstDashboard } from '@/fixtures/sellingGstFixtures';
import { fetchSellingGstDashboard, FinanceServiceError } from '@/services/sellingGstService';
import { formatInr } from '@/utils/format';

function wrap(el: React.ReactElement) {
  return renderToStaticMarkup(React.createElement(MemoryRouter, { initialEntries: ['/analytics'] }, el));
}

test('Phase 9.3 Currency & Date Safety: formats INR, guards zero denominators, and validates custom IST ranges', () => {
  assert.equal(formatInr(0), '₹0');
  assert.equal(formatInr(1255240), '₹12,55,240');

  assert.equal(computePercentOfTotal(50, 0), null);
  assert.equal(computePercentOfTotal(25, 200), 12.5);

  assert.equal(isValidCustomDateRange('30d', '', ''), true);
  assert.equal(isValidCustomDateRange('custom', '', '2026-12-01'), false);
  assert.equal(isValidCustomDateRange('custom', '2026-12-05', '2026-12-01'), false);
  assert.equal(isValidCustomDateRange('custom', '2026-12-01', '2026-12-01'), true);
  assert.equal(isValidCustomDateRange('custom', '2026-11-05', '2026-12-04'), true);
});

test('Phase 9.3 Zero vs Unavailable & GST Composition: preserves nulls cleanly without inventing tax or profit figures', () => {
  const partial = buildDevSellingGstDashboard('30d', '2026-11-05', '2026-12-04', 'partial_missing_cogs');
  assert.equal(partial.profitWaterfall.calculable, false);
  assert.equal(partial.profitWaterfall.cogsInr, null);
  assert.equal(partial.overview.estimatedProfitInr, null);

  const gstPending = buildDevSellingGstDashboard('30d', '2026-11-05', '2026-12-04', 'gst_pending');
  const compPending = computeGstComposition(gstPending.gstSummary);
  assert.equal(compPending.available, false);
  assert.equal(compPending.taxableValueInr, null);
  assert.equal(compPending.cgstInr, null);
  assert.equal(compPending.igstInr, null);

  const complete = buildDevSellingGstDashboard('30d', '2026-11-05', '2026-12-04', 'complete');
  const compComplete = computeGstComposition(complete.gstSummary);
  assert.equal(compComplete.available, true);
  assert.equal(
    (compComplete.intraStateTaxInr ?? 0) + (compComplete.interStateTaxInr ?? 0),
    (complete.gstSummary.cgstInr ?? 0) +
      (complete.gstSummary.sgstInr ?? 0) +
      (complete.gstSummary.igstInr ?? 0)
  );
  assert.equal(
    Number(
      (
        compComplete.cgstSharePct +
        compComplete.sgstSharePct +
        compComplete.igstSharePct
      ).toFixed(1)
    ) >= 99.8,
    true
  );
});

test('Phase 9.3 Product, Category, Payment & Ledger Helpers: separates COD collected vs pending and filters cleanly', () => {
  const data = buildDevSellingGstDashboard('30d', '2026-11-05', '2026-12-04', 'complete');
  const categories = computeCategoryPerformance(data.productRows, true);
  assert.equal(categories.length > 0, true);
  assert.equal(categories[0].grossProfitInr !== null, true);

  const restrictedCategories = computeCategoryPerformance(data.productRows, false);
  assert.equal(restrictedCategories[0].grossProfitInr, null);
  assert.equal(restrictedCategories[0].grossMarginPercent, null);

  const rankings = computeProductRankings(data.productRows);
  assert.equal(rankings.topProducts.length > 0, true);
  assert.equal(rankings.topProducts[0].netSalesInr >= rankings.topProducts[rankings.topProducts.length - 1].netSalesInr, true);

  // Payment breakdown: unpaid COD must NEVER count as collected cash
  const sampleWithPendingCod = {
    ...data,
    orderRows: [
      {
        orderId: 'o-paid-upi',
        orderNumber: 'VDY-1001',
        orderDateIst: '01 Dec 2026, 01:00 PM IST',
        customerName: 'Redacted',
        productAmountInr: 10000,
        discountsInr: 0,
        deliveryFeesInr: 0,
        packagingFeesInr: 0,
        taxableAmountInr: 8929,
        cgstInr: 535,
        sgstInr: 536,
        igstInr: 0,
        refundsInr: 0,
        finalOrderValueInr: 10000,
        paymentStatus: 'paid' as const,
        paymentMethod: 'Cashfree UPI',
        actualCourierExpenseInr: null,
      },
      {
        orderId: 'o-cod-pending',
        orderNumber: 'VDY-1002',
        orderDateIst: '02 Dec 2026, 02:00 PM IST',
        customerName: 'Redacted',
        productAmountInr: 5000,
        discountsInr: 0,
        deliveryFeesInr: 0,
        packagingFeesInr: 0,
        taxableAmountInr: 4464,
        cgstInr: 0,
        sgstInr: 0,
        igstInr: 536,
        refundsInr: 0,
        finalOrderValueInr: 5000,
        paymentStatus: 'pending' as const,
        paymentMethod: 'Cash on Delivery (COD)',
        actualCourierExpenseInr: null,
      },
    ],
  };

  const payStats = computePaymentPerformance(sampleWithPendingCod);
  assert.equal(payStats.paidCount, 1);
  assert.equal(payStats.paidAmountInr, 10000);
  assert.equal(payStats.pendingCount, 1);
  assert.equal(payStats.pendingAmountInr, 5000);
  assert.equal(payStats.codCount, 1);
  assert.equal(payStats.codCollectedCount, 0);
  assert.equal(payStats.codCollectedAmountInr, 0);

  const filtered = filterAndSortLedgerOrders(sampleWithPendingCod.orderRows, {
    query: 'VDY-1002',
    paymentStatus: 'pending',
    sort: 'value_asc',
  });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].orderId, 'o-cod-pending');
});

test('Phase 9.3 Charts, RBAC & Live Failure Safety: renders accessible charts, prevents formula injection, and rejects silent fixture fallback', async () => {
  // CSV escaping and spreadsheet formula-injection protection
  assert.equal(escapeCsvFormulaSafe(null), 'INSUFFICIENT_DATA');
  assert.equal(escapeCsvFormulaSafe(Number.NaN), 'INSUFFICIENT_DATA');
  assert.equal(escapeCsvFormulaSafe('=SUM(A1:A10)'), "'=SUM(A1:A10)");
  assert.equal(escapeCsvFormulaSafe('+cmd|calc'), "'+cmd|calc");
  assert.equal(escapeCsvFormulaSafe('-1+1'), "'-1+1");
  assert.equal(escapeCsvFormulaSafe('@admin'), "'@admin");
  assert.equal(escapeCsvFormulaSafe('Blazer, "Black"'), '"Blazer, ""Black"""');

  const emptyData = buildDevSellingGstDashboard('today', '2026-12-04', '2026-12-04', 'empty');
  const emptyChartHtml = wrap(
    React.createElement(RevenuePerformanceChart, {
      trends: emptyData.trends,
      loading: false,
      gstAvailable: emptyData.gstSummary.available,
      canSeeProfit: false,
      profitCalculable: false,
      periodLabel: emptyData.dateRange.periodLabel,
    })
  );
  assert.equal(emptyChartHtml.includes('No reporting intervals recorded'), true);

  const restrictedChartsHtml = wrap(
    React.createElement(SellingGstCharts, {
      trends: emptyData.trends,
      productRows: [],
      paymentMethods: [],
      gstAvailable: true,
      canSeeProfitAndExpenses: false,
      profitCalculable: false,
    })
  );
  assert.equal(restrictedChartsHtml.includes('restricted to OWNER'), true);

  // Live API failure (503) must NEVER silently fall back to fixtures
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        success: false,
        data: null,
        error: { code: 'SERVICE_UNAVAILABLE', message: 'Finance DB offline' },
      }),
      { status: 503, headers: { 'content-type': 'application/json' } }
    )) as typeof fetch;

  try {
    await assert.rejects(
      () =>
        fetchSellingGstDashboard({
          preset: '30d',
          startDateIst: '2026-11-05',
          endDateIst: '2026-12-04',
          isDevPreview: false,
          devScenario: 'complete',
          permissions: {
            canSeeFinancialDetails: true,
            canSeeCost: true,
            canReadOrders: true,
            canReadProducts: true,
          },
        }),
      (err: unknown) => err instanceof FinanceServiceError && err.status === 503
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
