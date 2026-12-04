import type {
  DevFinanceScenario,
  FinanceDatePreset,
  OrderFinanceLedgerRow,
  ProductFinanceRow,
  SalesTrendPoint,
  SellingGstDashboardData,
} from '@/types/sellingGst';

const PRESET_LABELS: Record<FinanceDatePreset, string> = {
  today: 'Today (IST)',
  yesterday: 'Yesterday (IST)',
  '7d': 'Last 7 Days (IST)',
  '30d': 'Last 30 Days (IST)',
  this_month: 'This Month (Dec 2026)',
  last_month: 'Last Month (Nov 2026)',
  this_year: 'This Financial Year (FY 2026–27)',
  custom: 'Custom Date Range',
};

const PRESET_SCALE: Record<FinanceDatePreset, number> = {
  today: 0.12,
  yesterday: 0.14,
  '7d': 0.35,
  '30d': 1,
  this_month: 0.28,
  last_month: 1.08,
  this_year: 4.15,
  custom: 0.62,
};

function scaleNum(base: number, factor: number): number {
  return Math.max(0, Math.round(base * factor));
}

const BASE_PRODUCTS: ProductFinanceRow[] = [
  {
    productId: 'prod-vdy-01',
    name: 'Kuro Architectural Blazer',
    sku: 'VDY-TL-01',
    category: 'tailoring',
    imageUrl: null,
    unitsSold: 14,
    grossSalesInr: 265860,
    discountsInr: 21000,
    netSalesInr: 244860,
    gstInr: 26235,
    productCostInr: 120400,
    estimatedGrossProfitInr: 124460,
    returnQty: 1,
  },
  {
    productId: 'prod-vdy-02',
    name: 'Monolith Bonded Storm Trench',
    sku: 'VDY-OW-02',
    category: 'outerwear',
    imageUrl: null,
    unitsSold: 9,
    grossSalesInr: 224910,
    discountsInr: 15000,
    netSalesInr: 209910,
    gstInr: 22490,
    productCostInr: 103500,
    estimatedGrossProfitInr: 106410,
    returnQty: 0,
  },
  {
    productId: 'prod-vdy-07',
    name: 'Atelier 520GSM Heavyweight Hoodie',
    sku: 'VDY-SW-07',
    category: 'streetwear',
    imageUrl: null,
    unitsSold: 22,
    grossSalesInr: 285780,
    discountsInr: 18500,
    netSalesInr: 267280,
    gstInr: 28637,
    productCostInr: 118800,
    estimatedGrossProfitInr: 148480,
    returnQty: 2,
  },
  {
    productId: 'prod-vdy-05',
    name: 'Solis Heavyweight Merino Turtleneck',
    sku: 'VDY-KN-05',
    category: 'knitwear',
    imageUrl: null,
    unitsSold: 18,
    grossSalesInr: 197820,
    discountsInr: 9900,
    netSalesInr: 187920,
    gstInr: 20134,
    productCostInr: 86400,
    estimatedGrossProfitInr: 101520,
    returnQty: 1,
  },
  {
    productId: 'prod-vdy-03',
    name: 'Vesper Pleated Cavalry Trouser',
    sku: 'VDY-TR-03',
    category: 'trousers',
    imageUrl: null,
    unitsSold: 16,
    grossSalesInr: 239840,
    discountsInr: 12000,
    netSalesInr: 227840,
    gstInr: 24411,
    productCostInr: 99200,
    estimatedGrossProfitInr: 128640,
    returnQty: 0,
  },
  {
    productId: 'prod-vdy-11',
    name: 'Kira Structured Silk Coat Dress',
    sku: 'VDY-DR-11',
    category: 'dresses',
    imageUrl: null,
    unitsSold: 7,
    grossSalesInr: 153930,
    discountsInr: 8000,
    netSalesInr: 145930,
    gstInr: 15635,
    productCostInr: 68600,
    estimatedGrossProfitInr: 77330,
    returnQty: 0,
  },
];

const BASE_ORDERS: OrderFinanceLedgerRow[] = [
  {
    orderId: 'ord-1001',
    orderNumber: 'VDY-2026-2604',
    orderDateIst: '02 Dec 2026, 03:12 PM IST',
    customerName: 'Aarav Sharma',
    productAmountInr: 18990,
    discountsInr: 2000,
    deliveryFeesInr: 0,
    packagingFeesInr: 49,
    taxableAmountInr: 15213,
    cgstInr: 913,
    sgstInr: 913,
    igstInr: 0,
    refundsInr: 0,
    finalOrderValueInr: 17039,
    paymentStatus: 'paid',
    paymentMethod: 'Cashfree UPI',
    actualCourierExpenseInr: 118,
  },
  {
    orderId: 'ord-1002',
    orderNumber: 'VDY-2026-2603',
    orderDateIst: '01 Dec 2026, 06:45 PM IST',
    customerName: 'Ananya Menon',
    productAmountInr: 24990,
    discountsInr: 2500,
    deliveryFeesInr: 0,
    packagingFeesInr: 49,
    taxableAmountInr: 20124,
    cgstInr: 0,
    sgstInr: 0,
    igstInr: 2415,
    refundsInr: 0,
    finalOrderValueInr: 22539,
    paymentStatus: 'paid',
    paymentMethod: 'Cashfree Card',
    actualCourierExpenseInr: 165,
  },
  {
    orderId: 'ord-1003',
    orderNumber: 'VDY-2026-2602',
    orderDateIst: '29 Nov 2026, 11:20 AM IST',
    customerName: 'Rohan Malhotra',
    productAmountInr: 8990,
    discountsInr: 0,
    deliveryFeesInr: 149,
    packagingFeesInr: 49,
    taxableAmountInr: 8204,
    cgstInr: 492,
    sgstInr: 492,
    igstInr: 0,
    refundsInr: 0,
    finalOrderValueInr: 9188,
    paymentStatus: 'paid',
    paymentMethod: 'Cash on Delivery',
    actualCourierExpenseInr: 142,
  },
  {
    orderId: 'ord-1004',
    orderNumber: 'VDY-2026-2598',
    orderDateIst: '25 Nov 2026, 01:08 PM IST',
    customerName: 'Kabir Khanna',
    productAmountInr: 12990,
    discountsInr: 0,
    deliveryFeesInr: 0,
    packagingFeesInr: 49,
    taxableAmountInr: 11642,
    cgstInr: 699,
    sgstInr: 698,
    igstInr: 0,
    refundsInr: 13039,
    finalOrderValueInr: 13039,
    paymentStatus: 'refunded',
    paymentMethod: 'Cashfree NetBanking',
    actualCourierExpenseInr: 210,
  },
  {
    orderId: 'ord-1005',
    orderNumber: 'VDY-2026-2595',
    orderDateIst: '19 Nov 2026, 08:30 PM IST',
    customerName: 'Nandini Rao',
    productAmountInr: 29980,
    discountsInr: 3000,
    deliveryFeesInr: 0,
    packagingFeesInr: 49,
    taxableAmountInr: 24133,
    cgstInr: 0,
    sgstInr: 0,
    igstInr: 2896,
    refundsInr: 0,
    finalOrderValueInr: 27029,
    paymentStatus: 'paid',
    paymentMethod: 'Cashfree UPI',
    actualCourierExpenseInr: 158,
  },
];

function buildTrendSeries(
  labels: string[],
  factor: number,
  gstAvailable: boolean,
  profitCalculable: boolean
): SalesTrendPoint[] {
  const weights = [0.78, 0.92, 0.85, 1.08, 1.15, 0.96, 1.24];
  return labels.map((label, idx) => {
    const w = weights[idx % weights.length] * factor;
    const grossSalesInr = scaleNum(185000, w);
    const discountsInr = scaleNum(12400, w);
    const refundsInr = idx % 3 === 0 ? scaleNum(6500, w) : 0;
    const deliveryCollectedInr = scaleNum(1800, w);
    const packagingCollectedInr = scaleNum(980, w);
    const netRevenueInr = grossSalesInr - discountsInr - refundsInr + deliveryCollectedInr + packagingCollectedInr;
    const cgstInr = gstAvailable ? scaleNum(6100, w) : null;
    const sgstInr = gstAvailable ? scaleNum(6100, w) : null;
    const igstInr = gstAvailable ? scaleNum(7400, w) : null;
    const expensesInr = profitCalculable ? scaleNum(112000, w) : null;
    const profitInr =
      profitCalculable && expensesInr !== null ? Math.max(0, netRevenueInr - expensesInr) : null;

    return {
      label,
      grossSalesInr,
      netRevenueInr,
      expensesInr,
      profitInr,
      cgstInr,
      sgstInr,
      igstInr,
      discountsInr,
      refundsInr,
      deliveryCollectedInr,
      packagingCollectedInr,
    };
  });
}

export function buildDevSellingGstDashboard(
  preset: FinanceDatePreset,
  startDateIst: string,
  endDateIst: string,
  scenario: DevFinanceScenario
): SellingGstDashboardData {
  const periodLabel =
    preset === 'custom' ? `${startDateIst} to ${endDateIst} (IST)` : PRESET_LABELS[preset];

  if (scenario === 'empty') {
    return {
      dataSourceMode: 'NO_DATA',
      freshnessLabel: 'DEV FIXTURE · EMPTY PERIOD CHECK',
      completenessNote: 'No completed orders or ledger entries exist in the selected period.',
      dateRange: { preset, startDateIst, endDateIst, periodLabel },
      overview: {
        grossProductSalesInr: 0,
        totalDiscountsInr: 0,
        netProductSalesInr: 0,
        deliveryFeesCollectedInr: 0,
        packagingFeesCollectedInr: 0,
        otherCustomerChargesInr: 0,
        totalGstInr: 0,
        totalRefundsInr: 0,
        netRevenueInr: 0,
        totalExpensesInr: 0,
        estimatedProfitInr: 0,
        deltasPercent: {
          grossProductSales: null,
          netProductSales: null,
          netRevenue: null,
          totalOrders: null,
        },
      },
      productSalesSummary: {
        totalMrpInr: 0,
        totalSellingPriceInr: 0,
        unitsSold: 0,
        productDiscountsInr: 0,
        couponDiscountsInr: 0,
        netProductSalesInr: 0,
        byCategory: [],
      },
      gstSummary: {
        available: true,
        statusBanner: 'No taxable sales recorded for this period.',
        totalTaxableValueInr: 0,
        cgstInr: 0,
        sgstInr: 0,
        igstInr: 0,
        totalGstCollectedInr: 0,
        gstOnRefundsCreditNotesInr: 0,
        netGstLiabilityEstimateInr: 0,
        periodBreakdown: [],
      },
      expenses: [],
      profitWaterfall: {
        calculable: true,
        netSalesInr: 0,
        cogsInr: 0,
        grossProfitInr: 0,
        operatingCollectionsInr: 0,
        recordedOperatingExpensesInr: 0,
        estimatedOperatingProfitInr: 0,
      },
      trends: { daily: [], weekly: [], monthly: [], yearly: [] },
      paymentMethods: [],
      productRows: [],
      orderRows: [],
    };
  }

  const factor = PRESET_SCALE[preset] ?? 1;
  const gstAvailable = scenario !== 'gst_pending';
  const profitCalculable = scenario === 'complete';

  const scaledProducts: ProductFinanceRow[] = BASE_PRODUCTS.map((p) => {
    const units = Math.max(1, scaleNum(p.unitsSold, factor));
    const gross = scaleNum(p.grossSalesInr, factor);
    const disc = scaleNum(p.discountsInr, factor);
    const net = Math.max(0, gross - disc);
    const gst = gstAvailable ? scaleNum(p.gstInr ?? 0, factor) : null;
    const cost = profitCalculable ? scaleNum(p.productCostInr ?? 0, factor) : null;
    const gp = profitCalculable && cost !== null ? net - cost : null;
    return {
      ...p,
      unitsSold: units,
      grossSalesInr: gross,
      discountsInr: disc,
      netSalesInr: net,
      gstInr: gst,
      productCostInr: cost,
      estimatedGrossProfitInr: gp,
      returnQty: factor < 0.2 ? 0 : scaleNum(p.returnQty, factor),
    };
  });

  const grossProductSalesInr = scaledProducts.reduce((s, r) => s + r.grossSalesInr, 0);
  const productDiscountsInr = scaledProducts.reduce((s, r) => s + r.discountsInr, 0);
  const couponDiscountsInr = scaleNum(28500, factor);
  const totalDiscountsInr = productDiscountsInr + couponDiscountsInr;
  const netProductSalesInr = Math.max(0, grossProductSalesInr - totalDiscountsInr);
  const deliveryFeesCollectedInr = scaleNum(14200, factor);
  const packagingFeesCollectedInr = scaleNum(4214, factor);
  const otherCustomerChargesInr = 0;
  const totalRefundsInr = scaleNum(32500, factor);
  const netRevenueInr =
    netProductSalesInr + deliveryFeesCollectedInr + packagingFeesCollectedInr - totalRefundsInr;

  const cgstInr = gstAvailable ? scaleNum(42180, factor) : null;
  const sgstInr = gstAvailable ? scaleNum(42180, factor) : null;
  const igstInr = gstAvailable ? scaleNum(46840, factor) : null;
  const totalGstInr =
    gstAvailable && cgstInr !== null && sgstInr !== null && igstInr !== null
      ? cgstInr + sgstInr + igstInr
      : null;
  const taxableValueInr = gstAvailable ? scaleNum(1093330, factor) : null;
  const gstCreditNotesInr = gstAvailable ? scaleNum(3482, factor) : null;

  const cogsInr = profitCalculable
    ? scaledProducts.reduce((s, r) => s + (r.productCostInr ?? 0), 0)
    : null;
  const courierExpensesInr = profitCalculable ? scaleNum(24600, factor) : null;
  const packMatExpenseInr = profitCalculable ? scaleNum(6800, factor) : null;
  const gatewayExpenseInr = profitCalculable ? scaleNum(23900, factor) : null;
  const marketingExpenseInr = profitCalculable ? scaleNum(48000, factor) : null;
  const returnPickupExpenseInr = profitCalculable ? scaleNum(3900, factor) : null;
  const refundHandlingExpenseInr = profitCalculable ? scaleNum(1800, factor) : null;
  const operatingOverheadInr = profitCalculable ? scaleNum(62000, factor) : null;

  const totalExpensesInr =
    profitCalculable &&
    cogsInr !== null &&
    courierExpensesInr !== null &&
    packMatExpenseInr !== null &&
    gatewayExpenseInr !== null &&
    marketingExpenseInr !== null &&
    returnPickupExpenseInr !== null &&
    refundHandlingExpenseInr !== null &&
    operatingOverheadInr !== null
      ? cogsInr +
        courierExpensesInr +
        packMatExpenseInr +
        gatewayExpenseInr +
        marketingExpenseInr +
        returnPickupExpenseInr +
        refundHandlingExpenseInr +
        operatingOverheadInr
      : null;

  const grossProfitInr = profitCalculable && cogsInr !== null ? netProductSalesInr - totalRefundsInr - cogsInr : null;
  const nonCogsExpensesInr =
    totalExpensesInr !== null && cogsInr !== null ? totalExpensesInr - cogsInr : null;
  const estimatedOperatingProfitInr =
    profitCalculable && grossProfitInr !== null && nonCogsExpensesInr !== null
      ? grossProfitInr + deliveryFeesCollectedInr + packagingFeesCollectedInr - nonCogsExpensesInr
      : null;

  const scaledOrders: OrderFinanceLedgerRow[] = BASE_ORDERS.map((o) => ({
    ...o,
    taxableAmountInr: gstAvailable ? o.taxableAmountInr : null,
    cgstInr: gstAvailable ? o.cgstInr : null,
    sgstInr: gstAvailable ? o.sgstInr : null,
    igstInr: gstAvailable ? o.igstInr : null,
    actualCourierExpenseInr: profitCalculable ? o.actualCourierExpenseInr : null,
  }));

  const mode =
    scenario === 'partial_missing_cogs'
      ? 'PARTIAL_DATA'
      : scenario === 'gst_pending'
      ? 'GST_PENDING_BACKEND'
      : 'DEVELOPMENT_PREVIEW_DATA';

  return {
    dataSourceMode: mode,
    freshnessLabel:
      mode === 'DEVELOPMENT_PREVIEW_DATA'
        ? 'DEV FIXTURE SAMPLE · LAST SYNC JUST NOW (IST)'
        : mode === 'PARTIAL_DATA'
        ? 'DEV SIMULATION: PARTIAL DATA (MISSING COGS & COURIER BILLS)'
        : 'DEV SIMULATION: GST DATA PENDING BACKEND',
    completenessNote:
      mode === 'DEVELOPMENT_PREVIEW_DATA'
        ? 'All preview ledger metrics are illustrative development fixtures for UI verification — never live accounting records.'
        : mode === 'PARTIAL_DATA'
        ? 'Missing COGS and Shiprocket courier settlement rows force Profit & Expenses to INSUFFICIENT DATA TO CALCULATE.'
        : 'Backend tax engine unavailable — GST section reports GST DATA PENDING BACKEND rather than guessing rates.',
    dateRange: { preset, startDateIst, endDateIst, periodLabel },
    overview: {
      grossProductSalesInr,
      totalDiscountsInr,
      netProductSalesInr,
      deliveryFeesCollectedInr,
      packagingFeesCollectedInr,
      otherCustomerChargesInr,
      totalGstInr,
      totalRefundsInr,
      netRevenueInr,
      totalExpensesInr,
      estimatedProfitInr: estimatedOperatingProfitInr,
      deltasPercent: {
        grossProductSales: 11.4,
        netProductSales: 9.8,
        netRevenue: 8.6,
        totalOrders: 14.2,
      },
    },
    productSalesSummary: {
      totalMrpInr: scaleNum(grossProductSalesInr * 1.12, 1),
      totalSellingPriceInr: grossProductSalesInr,
      unitsSold: scaledProducts.reduce((s, p) => s + p.unitsSold, 0),
      productDiscountsInr,
      couponDiscountsInr,
      netProductSalesInr,
      byCategory: scaledProducts.map((p) => ({
        category: p.category,
        label: p.category.toUpperCase(),
        unitsSold: p.unitsSold,
        revenueInr: p.netSalesInr,
      })),
    },
    gstSummary: {
      available: gstAvailable,
      statusBanner: gstAvailable
        ? 'Authoritative server-style GST breakup (CGST + SGST intra-state, IGST inter-state). Non-filing reconciliation view.'
        : 'GST DATA PENDING BACKEND — Tax breakdown awaits backend /api/v1/admin/finance/gst-summary deployment.',
      totalTaxableValueInr: taxableValueInr,
      cgstInr,
      sgstInr,
      igstInr,
      totalGstCollectedInr: totalGstInr,
      gstOnRefundsCreditNotesInr: gstCreditNotesInr,
      netGstLiabilityEstimateInr:
        totalGstInr !== null && gstCreditNotesInr !== null
          ? Math.max(0, totalGstInr - gstCreditNotesInr)
          : null,
      periodBreakdown: gstAvailable
        ? [
            {
              periodLabel: 'Week 1',
              taxableValueInr: scaleNum(265000, factor),
              cgstInr: scaleNum(10200, factor),
              sgstInr: scaleNum(10200, factor),
              igstInr: scaleNum(11400, factor),
              totalGstInr: scaleNum(31800, factor),
            },
            {
              periodLabel: 'Week 2',
              taxableValueInr: scaleNum(290000, factor),
              cgstInr: scaleNum(11100, factor),
              sgstInr: scaleNum(11100, factor),
              igstInr: scaleNum(12600, factor),
              totalGstInr: scaleNum(34800, factor),
            },
            {
              periodLabel: 'Week 3–4',
              taxableValueInr: scaleNum(538330, factor),
              cgstInr: scaleNum(20880, factor),
              sgstInr: scaleNum(20880, factor),
              igstInr: scaleNum(22840, factor),
              totalGstInr: scaleNum(64600, factor),
            },
          ]
        : [],
    },
    expenses: [
      {
        id: 'exp-cogs',
        category: 'Product Purchase Cost / COGS',
        amountInr: cogsInr,
        source: 'Inventory Cost Ledger (products.cost_price_inr)',
        recordingStatus: profitCalculable ? 'Recorded' : 'Pending Reconciliation',
        explanation: 'Landed garment manufacturing & atelier production cost for sold units.',
      },
      {
        id: 'exp-courier',
        category: 'Actual Courier Charges (Shiprocket)',
        amountInr: courierExpensesInr,
        source: 'Shiprocket AWB Freight Invoices',
        recordingStatus: profitCalculable ? 'Recorded' : 'Pending Reconciliation',
        explanation:
          'Actual freight billed by Shiprocket carriers — completely separate from customer delivery fee collected.',
      },
      {
        id: 'exp-pack',
        category: 'Packaging Material Expenses',
        amountInr: packMatExpenseInr,
        source: 'Warehouse Procurement',
        recordingStatus: profitCalculable ? 'Recorded' : 'Pending Reconciliation',
        explanation: 'Rigid atelier boxes, tissue wraps, dust bags, and tamper seals.',
      },
      {
        id: 'exp-pg',
        category: 'Payment Gateway Charges (Cashfree)',
        amountInr: gatewayExpenseInr,
        source: 'Cashfree Settlement Webhook MDR',
        recordingStatus: profitCalculable ? 'Recorded' : 'Partial',
        explanation: 'MDR & gateway settlement deductions across UPI, cards, and NetBanking.',
      },
      {
        id: 'exp-mkt',
        category: 'Marketing & Advertising Expenses',
        amountInr: marketingExpenseInr,
        source: 'Manual Ops Expense Entry',
        recordingStatus: profitCalculable ? 'Recorded' : 'Pending Reconciliation',
        explanation: 'Campaign shoots and paid acquisition spend allocated to period.',
      },
      {
        id: 'exp-rvp',
        category: 'Return Pickup Expenses',
        amountInr: returnPickupExpenseInr,
        source: 'Shiprocket Reverse Logistics',
        recordingStatus: profitCalculable ? 'Recorded' : 'Pending Reconciliation',
        explanation: 'Reverse courier charges incurred on approved return pickups.',
      },
      {
        id: 'exp-ref',
        category: 'Refund Processing & Re-stocking Expenses',
        amountInr: refundHandlingExpenseInr,
        source: 'Returns QC Ledger',
        recordingStatus: profitCalculable ? 'Recorded' : 'Pending Reconciliation',
        explanation: 'Inspection & re-conditioning costs for returned inventory.',
      },
      {
        id: 'exp-ops',
        category: 'Operating & Fulfillment Overhead',
        amountInr: operatingOverheadInr,
        source: 'financial_expenses table',
        recordingStatus: profitCalculable ? 'Recorded' : 'Pending Reconciliation',
        explanation: 'Studio storage, dispatch staffing, and platform overhead.',
      },
    ],
    profitWaterfall: {
      calculable: profitCalculable,
      reasonIfUnavailable: profitCalculable
        ? undefined
        : 'INSUFFICIENT DATA TO CALCULATE: Complete COGS and Shiprocket courier settlement expenses are missing for this period.',
      netSalesInr: netProductSalesInr - totalRefundsInr,
      cogsInr,
      grossProfitInr,
      operatingCollectionsInr: deliveryFeesCollectedInr + packagingFeesCollectedInr,
      recordedOperatingExpensesInr: nonCogsExpensesInr,
      estimatedOperatingProfitInr,
    },
    trends: {
      daily: buildTrendSeries(
        ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
        factor * 0.14,
        gstAvailable,
        profitCalculable
      ),
      weekly: buildTrendSeries(
        ['W1', 'W2', 'W3', 'W4'],
        factor * 0.25,
        gstAvailable,
        profitCalculable
      ),
      monthly: buildTrendSeries(
        ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
        factor * 0.85,
        gstAvailable,
        profitCalculable
      ),
      yearly: buildTrendSeries(
        ['FY 24', 'FY 25', 'FY 26', 'FY 27 (YTD)'],
        factor * 3.1,
        gstAvailable,
        profitCalculable
      ),
    },
    paymentMethods: [
      { method: 'Cashfree UPI', ordersCount: scaleNum(42, factor), amountInr: scaleNum(542000, factor), sharePercent: 48 },
      { method: 'Cashfree Cards', ordersCount: scaleNum(26, factor), amountInr: scaleNum(394000, factor), sharePercent: 34 },
      { method: 'Cashfree NetBanking', ordersCount: scaleNum(10, factor), amountInr: scaleNum(128000, factor), sharePercent: 11 },
      { method: 'Cash on Delivery', ordersCount: scaleNum(8, factor), amountInr: scaleNum(82000, factor), sharePercent: 7 },
    ],
    productRows: scaledProducts,
    orderRows: scaledOrders,
  };
}
