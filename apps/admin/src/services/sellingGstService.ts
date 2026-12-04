import { buildDevSellingGstDashboard } from '@/fixtures/sellingGstFixtures';
import { adminApiClient, AdminApiError } from '@/services/adminApiClient';
import type {
  DevFinanceScenario,
  FinanceDatePreset,
  SellingGstDashboardData,
} from '@/types/sellingGst';

export async function fetchSellingGstDashboard(params: {
  preset: FinanceDatePreset;
  startDateIst: string;
  endDateIst: string;
  isDevPreview: boolean;
  devScenario: DevFinanceScenario;
}): Promise<SellingGstDashboardData> {
  if (params.isDevPreview && import.meta.env.DEV) {
    if (params.devScenario === 'api_offline') {
      throw new AdminApiError(
        'Financial & GST Reporting API (/api/v1/admin/finance/*) is offline. Backend deployment required before viewing live ledger totals.',
        0,
        'NETWORK_UNREACHABLE'
      );
    }
    return buildDevSellingGstDashboard(
      params.preset,
      params.startDateIst,
      params.endDateIst,
      params.devScenario
    );
  }

  const query = new URLSearchParams({
    preset: params.preset,
    start: params.startDateIst,
    end: params.endDateIst,
    tz: 'Asia/Kolkata',
  }).toString();

  const [overviewRes, trendsRes, gstRes, expensesRes, productsRes, ordersRes, profitRes] =
    await Promise.all([
      adminApiClient.get<SellingGstDashboardData['overview']>(`/admin/finance/overview?${query}`),
      adminApiClient.get<SellingGstDashboardData['trends']>(`/admin/finance/sales-trends?${query}`),
      adminApiClient.get<SellingGstDashboardData['gstSummary']>(`/admin/finance/gst-summary?${query}`),
      adminApiClient.get<SellingGstDashboardData['expenses']>(`/admin/finance/expenses?${query}`),
      adminApiClient.get<SellingGstDashboardData['productRows']>(`/admin/finance/products?${query}`),
      adminApiClient.get<SellingGstDashboardData['orderRows']>(`/admin/finance/orders?${query}`),
      adminApiClient.get<SellingGstDashboardData['profitWaterfall']>(`/admin/finance/profit?${query}`),
    ]);

  return {
    dataSourceMode:
      gstRes.data.available && profitRes.data.calculable
        ? 'LIVE_BACKEND_DATA'
        : !gstRes.data.available
        ? 'GST_PENDING_BACKEND'
        : 'PARTIAL_DATA',
    freshnessLabel: `LIVE BACKEND DATA · SYNCED ${new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })} IST`,
    completenessNote: 'Calculated strictly from verified Supabase & Cashfree/Shiprocket records.',
    dateRange: {
      preset: params.preset,
      startDateIst: params.startDateIst,
      endDateIst: params.endDateIst,
      periodLabel: `${params.startDateIst} to ${params.endDateIst} (IST)`,
    },
    overview: overviewRes.data,
    productSalesSummary: {
      totalMrpInr: overviewRes.data.grossProductSalesInr,
      totalSellingPriceInr: overviewRes.data.grossProductSalesInr,
      unitsSold: productsRes.data.reduce((s, r) => s + r.unitsSold, 0),
      productDiscountsInr: overviewRes.data.totalDiscountsInr,
      couponDiscountsInr: 0,
      netProductSalesInr: overviewRes.data.netProductSalesInr,
      byCategory: [],
    },
    gstSummary: gstRes.data,
    expenses: expensesRes.data,
    profitWaterfall: profitRes.data,
    trends: trendsRes.data,
    paymentMethods: [],
    productRows: productsRes.data,
    orderRows: ordersRes.data,
  };
}

function escapeCsvCell(val: string | number | null | undefined): string {
  const s = val === null || val === undefined ? 'INSUFFICIENT_DATA' : String(val);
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
  const isOfficial = params.data.dataSourceMode === 'LIVE_BACKEND_DATA' && params.data.gstSummary.available;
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
