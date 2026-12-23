import { buildDevSellingGstDashboard } from '@/fixtures/sellingGstFixtures';
import { adminApiClient, AdminApiError } from '@/services/adminApiClient';
import type {
  DevFinanceScenario,
  FinanceDatePreset,
  FinanceErrorCategory,
  FinanceSectionAvailability,
  FinanceSectionStatus,
  FinanceTrendGranularity,
  SalesTrendPoint,
  SellingGstDashboardData,
} from '@/types/sellingGst';

export interface FinanceRoleScope {
  canSeeFinancialDetails?: boolean;
  canSeeCost?: boolean;
  canReadOrders?: boolean;
  canReadProducts?: boolean;
}

export class FinanceServiceError extends Error {
  public readonly status: number;
  public readonly category: FinanceErrorCategory;
  public readonly code: string;

  constructor(
    message: string,
    status: number,
    category: FinanceErrorCategory,
    code: string
  ) {
    super(message);
    this.name = 'FinanceServiceError';
    this.status = status;
    this.category = category;
    this.code = code;
  }
}

export function classifyFinanceHttpError(err: unknown, fallbackLabel: string): FinanceServiceError {
  if (err instanceof FinanceServiceError) return err;
  if (err instanceof AdminApiError) {
    if (err.status === 401) {
      return new FinanceServiceError(
        err.message || 'Admin session expired or missing authentication (HTTP 401). Please sign in again.',
        401,
        'session_expired',
        err.code || 'UNAUTHORIZED'
      );
    }
    if (err.status === 403) {
      return new FinanceServiceError(
        err.message || `Permission denied (${fallbackLabel} returned HTTP 403 Forbidden).`,
        403,
        'forbidden',
        err.code || 'FORBIDDEN'
      );
    }
    if (err.status >= 500) {
      return new FinanceServiceError(
        err.message || `Server error (${err.status}) on ${fallbackLabel}.`,
        err.status,
        'server',
        err.code || 'SERVER_ERROR'
      );
    }
    if (
      err.status === 0 ||
      err.status === 408 ||
      err.code === 'NETWORK_UNREACHABLE' ||
      err.code === 'REQUEST_TIMEOUT'
    ) {
      return new FinanceServiceError(
        err.message || `Financial & GST Reporting API (${fallbackLabel}) is unreachable.`,
        err.status,
        'network',
        err.code || 'NETWORK_UNREACHABLE'
      );
    }
    return new FinanceServiceError(err.message, err.status, 'server', err.code);
  }
  return new FinanceServiceError(
    err instanceof Error ? err.message : `Unable to reach ${fallbackLabel}.`,
    0,
    'network',
    'NETWORK_UNREACHABLE'
  );
}

const EMPTY_TRENDS: Record<FinanceTrendGranularity, SalesTrendPoint[]> = {
  daily: [],
  weekly: [],
  monthly: [],
  yearly: [],
};

function sanitizeScopedFinancialFields(
  data: SellingGstDashboardData,
  permissions: FinanceRoleScope,
  overrides: FinanceSectionAvailability = {}
): SellingGstDashboardData {
  const allowProfitDetails = permissions.canSeeFinancialDetails ?? true;
  const allowCost = permissions.canSeeCost ?? allowProfitDetails;
  const allowOrders = permissions.canReadOrders ?? true;
  const allowProducts = permissions.canReadProducts ?? true;

  const sectionStatus: FinanceSectionAvailability = {
    trends: overrides.trends ?? { status: 'ok' },
    gst: overrides.gst ?? { status: 'ok' },
    expenses:
      overrides.expenses ??
      (allowProfitDetails
        ? { status: 'ok' }
        : {
            status: 'restricted',
            httpStatus: 403,
            message: 'Restricted: OWNER authorization (`analytics:financial_details`) required.',
          }),
    profit:
      overrides.profit ??
      (allowProfitDetails
        ? { status: 'ok' }
        : {
            status: 'restricted',
            httpStatus: 403,
            message: 'Restricted: Gross & Operating Profit require OWNER authorization.',
          }),
    products:
      overrides.products ??
      (allowProducts
        ? { status: 'ok' }
        : {
            status: 'restricted',
            httpStatus: 403,
            message: 'Restricted: Product finance breakdown unavailable for current role.',
          }),
    orders:
      overrides.orders ??
      (allowOrders
        ? { status: 'ok' }
        : {
            status: 'restricted',
            httpStatus: 403,
            message: 'Restricted: Customer order financial ledger unavailable for current role.',
          }),
  };

  const expensesRestricted = sectionStatus.expenses?.status !== 'ok';
  const profitRestricted = sectionStatus.profit?.status !== 'ok';
  const productsRestricted = sectionStatus.products?.status !== 'ok';
  const ordersRestricted = sectionStatus.orders?.status !== 'ok';

  return {
    ...data,
    overview: {
      ...data.overview,
      totalExpensesInr: expensesRestricted ? null : data.overview.totalExpensesInr,
      estimatedProfitInr: profitRestricted ? null : data.overview.estimatedProfitInr,
    },
    productSalesSummary: {
      ...data.productSalesSummary,
      unitsSold: productsRestricted ? null : data.productSalesSummary.unitsSold,
    },
    expenses: expensesRestricted ? [] : data.expenses,
    profitWaterfall: profitRestricted
      ? {
          calculable: false,
          reasonIfUnavailable:
            sectionStatus.profit?.message ??
            'Profit details are restricted or unavailable for the current role.',
          netSalesInr: data.overview.netProductSalesInr,
          cogsInr: null,
          grossProfitInr: null,
          operatingCollectionsInr:
            data.overview.deliveryFeesCollectedInr + data.overview.packagingFeesCollectedInr,
          recordedOperatingExpensesInr: null,
          estimatedOperatingProfitInr: null,
        }
      : data.profitWaterfall,
    productRows: productsRestricted
      ? []
      : data.productRows.map((row) => ({
          ...row,
          productCostInr: allowCost && !profitRestricted ? row.productCostInr : null,
          estimatedGrossProfitInr:
            allowProfitDetails && !profitRestricted ? row.estimatedGrossProfitInr : null,
        })),
    orderRows: ordersRestricted
      ? []
      : data.orderRows.map((row) => ({
          ...row,
          actualCourierExpenseInr:
            allowProfitDetails && !expensesRestricted ? row.actualCourierExpenseInr : null,
        })),
    sectionStatus,
  };
}

function settledOrClassify<T>(
  outcome: PromiseSettledResult<{ data: T }>,
  label: string
): { value: T | null; sectionStatus: FinanceSectionStatus; authError: FinanceServiceError | null } {
  if (outcome.status === 'fulfilled') {
    return { value: outcome.value.data, sectionStatus: { status: 'ok' }, authError: null };
  }
  const classified = classifyFinanceHttpError(outcome.reason, label);
  if (classified.category === 'session_expired') {
    return {
      value: null,
      sectionStatus: { status: 'unavailable', httpStatus: 401, message: classified.message },
      authError: classified,
    };
  }
  if (classified.category === 'forbidden') {
    return {
      value: null,
      sectionStatus: { status: 'restricted', httpStatus: 403, message: classified.message },
      authError: null,
    };
  }
  return {
    value: null,
    sectionStatus: {
      status: 'unavailable',
      httpStatus: classified.status,
      message: classified.message,
    },
    authError: null,
  };
}

export async function fetchSellingGstDashboard(params: {
  preset: FinanceDatePreset;
  startDateIst: string;
  endDateIst: string;
  isDevPreview: boolean;
  devScenario: DevFinanceScenario;
  permissions?: FinanceRoleScope;
}): Promise<SellingGstDashboardData> {
  const scope: FinanceRoleScope = {
    canSeeFinancialDetails: params.permissions?.canSeeFinancialDetails ?? true,
    canSeeCost: params.permissions?.canSeeCost ?? params.permissions?.canSeeFinancialDetails ?? true,
    canReadOrders: params.permissions?.canReadOrders ?? true,
    canReadProducts: params.permissions?.canReadProducts ?? true,
  };

  if (params.isDevPreview && (import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__)) {
    if (params.devScenario === 'api_offline') {
      throw new FinanceServiceError(
        'Financial & GST Reporting API (/api/v1/admin/finance/*) is offline. Backend deployment required before viewing live ledger totals.',
        0,
        'network',
        'NETWORK_UNREACHABLE'
      );
    }
    const fixtureData = buildDevSellingGstDashboard(
      params.preset,
      params.startDateIst,
      params.endDateIst,
      params.devScenario
    );
    return sanitizeScopedFinancialFields(fixtureData, scope);
  }

  const queryParams = new URLSearchParams({
    preset: params.preset,
    tz: 'Asia/Kolkata',
  });
  if (params.preset === 'custom') {
    queryParams.set('start', params.startDateIst);
    queryParams.set('end', params.endDateIst);
  }
  const query = queryParams.toString();

  // Core overview is required for any Selling & GST view. Trends/GST run alongside it independently.
  const [overviewSettled, trendsSettled, gstSettled] = await Promise.allSettled([
    adminApiClient.get<SellingGstDashboardData['overview']>(`/admin/finance/overview?${query}`),
    adminApiClient.get<SellingGstDashboardData['trends']>(`/admin/finance/sales-trends?${query}`),
    adminApiClient.get<SellingGstDashboardData['gstSummary']>(`/admin/finance/gst-summary?${query}`),
  ]);

  if (overviewSettled.status === 'rejected') {
    throw classifyFinanceHttpError(overviewSettled.reason, '/admin/finance/overview');
  }

  const overview = overviewSettled.value.data;
  const trendsParsed = settledOrClassify(trendsSettled, '/admin/finance/sales-trends');
  const gstParsed = settledOrClassify(gstSettled, '/admin/finance/gst-summary');

  if (trendsParsed.authError) throw trendsParsed.authError;
  if (gstParsed.authError) throw gstParsed.authError;

  // Permission-restricted & role-scoped endpoints execute independently without failing core sales/GST telemetry.
  const [expensesSettled, profitSettled, productsSettled, ordersSettled] = await Promise.allSettled([
    scope.canSeeFinancialDetails
      ? adminApiClient.get<SellingGstDashboardData['expenses']>(`/admin/finance/expenses?${query}`)
      : Promise.reject(
          new AdminApiError('OWNER authorization required for /admin/finance/expenses', 403, 'FORBIDDEN_ROLE')
        ),
    scope.canSeeFinancialDetails
      ? adminApiClient.get<SellingGstDashboardData['profitWaterfall']>(`/admin/finance/profit?${query}`)
      : Promise.reject(
          new AdminApiError('OWNER authorization required for /admin/finance/profit', 403, 'FORBIDDEN_ROLE')
        ),
    scope.canReadProducts
      ? adminApiClient.get<SellingGstDashboardData['productRows']>(`/admin/finance/products?${query}`)
      : Promise.reject(
          new AdminApiError('Product read permission required for /admin/finance/products', 403, 'FORBIDDEN_ROLE')
        ),
    scope.canReadOrders
      ? adminApiClient.get<SellingGstDashboardData['orderRows']>(`/admin/finance/orders?${query}`)
      : Promise.reject(
          new AdminApiError('Order read permission required for /admin/finance/orders', 403, 'FORBIDDEN_ROLE')
        ),
  ]);

  const expensesParsed = settledOrClassify(expensesSettled, '/admin/finance/expenses');
  const profitParsed = settledOrClassify(profitSettled, '/admin/finance/profit');
  const productsParsed = settledOrClassify(productsSettled, '/admin/finance/products');
  const ordersParsed = settledOrClassify(ordersSettled, '/admin/finance/orders');

  if (expensesParsed.authError) throw expensesParsed.authError;
  if (profitParsed.authError) throw profitParsed.authError;
  if (productsParsed.authError) throw productsParsed.authError;
  if (ordersParsed.authError) throw ordersParsed.authError;

  const gstSummary = gstParsed.value ?? {
    available: false,
    statusBanner:
      gstParsed.sectionStatus.status === 'restricted'
        ? gstParsed.sectionStatus.message ?? 'Restricted (HTTP 403).'
        : gstParsed.sectionStatus.message ?? 'GST summary unavailable from backend.',
    totalTaxableValueInr: null,
    cgstInr: null,
    sgstInr: null,
    igstInr: null,
    totalGstCollectedInr: null,
    gstOnRefundsCreditNotesInr: null,
    netGstLiabilityEstimateInr: null,
    periodBreakdown: [],
  };

  const profitWaterfall = profitParsed.value ?? {
    calculable: false,
    reasonIfUnavailable:
      profitParsed.sectionStatus.message ?? 'Profit data restricted or unavailable.',
    netSalesInr: overview.netProductSalesInr,
    cogsInr: null,
    grossProfitInr: null,
    operatingCollectionsInr:
      overview.deliveryFeesCollectedInr + overview.packagingFeesCollectedInr,
    recordedOperatingExpensesInr: null,
    estimatedOperatingProfitInr: null,
  };

  const productRows = productsParsed.value ?? [];
  const orderRows = ordersParsed.value ?? [];
  const expenses = expensesParsed.value ?? [];
  const trends = trendsParsed.value ?? EMPTY_TRENDS;

  const combined: SellingGstDashboardData = {
    dataSourceMode:
      gstSummary.available && profitWaterfall.calculable
        ? 'LIVE_BACKEND_DATA'
        : !gstSummary.available
          ? 'GST_PENDING_BACKEND'
          : 'PARTIAL_DATA',
    freshnessLabel: `LIVE BACKEND DATA · SYNCED ${new Date().toLocaleTimeString('en-IN', {
      timeZone: 'Asia/Kolkata',
    })} IST`,
    completenessNote: 'Calculated strictly from verified Supabase & Cashfree/Shiprocket records.',
    dateRange: {
      preset: params.preset,
      startDateIst: params.preset === 'custom' ? params.startDateIst : params.preset,
      endDateIst: params.preset === 'custom' ? params.endDateIst : params.preset,
      periodLabel:
        params.preset === 'custom'
          ? `${params.startDateIst} to ${params.endDateIst} (IST)`
          : params.preset === 'today'
            ? 'Today (IST)'
            : params.preset === 'yesterday'
              ? 'Yesterday (IST)'
              : params.preset === '7d'
                ? 'Last 7 Days (IST)'
                : params.preset === '30d'
                  ? 'Last 30 Days (IST)'
                  : params.preset === 'this_month'
                    ? 'This Month (IST)'
                    : params.preset === 'last_month'
                      ? 'Last Month (IST)'
                      : 'This Year (IST)',
    },
    overview,
    productSalesSummary: {
      totalMrpInr: overview.grossProductSalesInr,
      totalSellingPriceInr: overview.grossProductSalesInr,
      unitsSold:
        productsParsed.sectionStatus.status === 'ok'
          ? productRows.reduce((s, r) => s + r.unitsSold, 0)
          : null,
      productDiscountsInr: overview.totalDiscountsInr,
      couponDiscountsInr: 0,
      netProductSalesInr: overview.netProductSalesInr,
      byCategory: [],
    },
    gstSummary,
    expenses,
    profitWaterfall,
    trends,
    paymentMethods: [],
    productRows,
    orderRows,
  };

  return sanitizeScopedFinancialFields(combined, scope, {
    trends: trendsParsed.sectionStatus,
    gst: gstParsed.sectionStatus,
    expenses: expensesParsed.sectionStatus,
    profit: profitParsed.sectionStatus,
    products: productsParsed.sectionStatus,
    orders: ordersParsed.sectionStatus,
  });
}

function escapeCsvCell(val: string | number | null | undefined): string {
  if (val === null || val === undefined) return 'INSUFFICIENT_DATA';
  if (typeof val === 'number') {
    return Number.isFinite(val) ? String(val) : 'INSUFFICIENT_DATA';
  }
  let s = String(val);
  // Prevent CSV spreadsheet formula injection on string cells.
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function downloadCsvWithMetadata(params: {
  filename: string;
  reportTitle: string;
  data: SellingGstDashboardData;
  headers: string[];
  rows: Array<Array<string | number | null | undefined>>;
}): void {
  const isOfficial =
    params.data.dataSourceMode === 'LIVE_BACKEND_DATA' && params.data.gstSummary.available;
  const metaLines = [
    ['Report', params.reportTitle],
    ['Generated At (IST)', `${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST`],
    ['Selected Period', params.data.dateRange.periodLabel],
    ['Currency', 'INR'],
    ['Data Source', params.data.dataSourceMode],
    [
      'Completeness & Tax Status',
      isOfficial
        ? 'COMPLETE BACKEND DATASET'
        : 'NON-OFFICIAL ESTIMATE / PREVIEW — NOT FOR STATUTORY GST FILING',
    ],
    [],
  ];

  const csvContent = [
    ...metaLines.map((line) => line.map(escapeCsvCell).join(',')),
    params.headers.map(escapeCsvCell).join(','),
    ...params.rows.map((row) => row.map(escapeCsvCell).join(',')),
  ].join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = params.filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Fetches authoritative server CSV export from GET /api/v1/admin/finance/reports/export
 * and triggers browser file download cleanly without inventing statutory GST values client-side.
 */
export async function exportAdminFinanceReportCsv(params: {
  preset: FinanceDatePreset;
  startDateIst: string;
  endDateIst: string;
  reportType?: 'summary' | 'gst' | 'orders' | 'expenses';
  filename?: string;
}): Promise<string> {
  const queryParams = new URLSearchParams({
    preset: params.preset,
    tz: 'Asia/Kolkata',
  });
  if (params.preset === 'custom') {
    queryParams.set('start', params.startDateIst);
    queryParams.set('end', params.endDateIst);
  }
  const query = queryParams.toString();
  const suffix = params.reportType ? `&reportType=${encodeURIComponent(params.reportType)}` : '';
  const csvText = await adminApiClient.getText(`/admin/finance/reports/export?${query}${suffix}`);
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download =
      params.filename ?? `videya-finance-${params.reportType ?? 'summary'}-${params.preset}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }
  return csvText;
}

export interface RecordFinanceExpensePayload {
  category: string;
  description: string;
  amountInr: number;
  incurredDateIst: string;
  referenceNumber?: string;
}

export async function recordAdminFinanceExpense(
  payload: RecordFinanceExpensePayload
): Promise<unknown> {
  const res = await adminApiClient.post('/admin/finance/expenses', payload);
  return res.data;
}
