import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowUpDown,
  BarChart3,
  CreditCard,
  ExternalLink,
  RotateCcw,
  ShieldAlert,
  TrendingDown,
} from 'lucide-react';
import { SectionCard, StatusBadge } from '@/components/common/AdminPrimitives';
import { MediaThumb } from '@/components/common/CommercePrimitives';
import type { SellingGstDashboardData } from '@/types/sellingGst';
import { formatInr } from '@/utils/format';
import {
  computeCategoryPerformance,
  computePaymentPerformance,
  computeProductRankings,
} from './financeDisplayHelpers';

export function AnalyticsProfitabilityPanel({
  data,
  canSeeFinancialDetails,
}: {
  data: SellingGstDashboardData;
  canSeeFinancialDetails: boolean;
}) {
  const profit = data.profitWaterfall;
  const restricted = !canSeeFinancialDetails || data.sectionStatus?.profit?.status === 'restricted';
  const unavailable = data.sectionStatus?.profit?.status === 'unavailable';
  const grossMarginPct =
    !restricted &&
    profit.calculable &&
    profit.grossProfitInr !== null &&
    profit.netSalesInr > 0
      ? Number(((profit.grossProfitInr / profit.netSalesInr) * 100).toFixed(1))
      : null;

  const maxBarBase = Math.max(
    1,
    data.overview.netRevenueInr,
    profit.cogsInr ?? 0,
    profit.recordedOperatingExpensesInr ?? 0,
    Math.max(0, profit.estimatedOperatingProfitInr ?? 0)
  );

  return (
    <SectionCard
      eyebrow="PROFITABILITY BREAKDOWN (NON-STATUTORY ESTIMATE)"
      title="Profitability & Margin Reality"
      action={
        <StatusBadge
          label={
            restricted
              ? 'OWNER Role Required'
              : profit.calculable
                ? 'Estimated Profit Available'
                : 'Insufficient Cost Data'
          }
          tone={restricted ? 'warning' : profit.calculable ? 'success' : 'warning'}
        />
      }
    >
      {restricted ? (
        <div className="p-4 rounded-[10px] border border-[#D97706]/30 bg-[#D97706]/8 flex items-start gap-2.5 text-xs text-[#92400E]">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-[#D97706]" />
          <p className="leading-relaxed">
            COGS, carrier bills, gateway MDR, and gross/operating profit metrics are restricted strictly to{' '}
            <strong>OWNER</strong> (`analytics:financial_details`). No sensitive cost data was fetched or exposed.
          </p>
        </div>
      ) : unavailable ? (
        <div className="p-4 rounded-[10px] border border-[#DC2626]/30 bg-[#DC2626]/6 text-xs text-[#B91C1C]">
          {data.sectionStatus?.profit?.message || 'Profit waterfall service unavailable.'}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
            <div className="p-3 rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC]">
              <span className="text-[10px] font-semibold uppercase text-[#64748B] block">
                Net Product Sales
              </span>
              <strong className="font-mono text-sm text-[#111827] tabular-nums mt-1 block">
                {formatInr(profit.netSalesInr)}
              </strong>
            </div>

            <div className="p-3 rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC]">
              <span className="text-[10px] font-semibold uppercase text-[#64748B] block">
                COGS
              </span>
              <strong className="font-mono text-sm text-[#111827] tabular-nums mt-1 block">
                {profit.cogsInr !== null ? formatInr(profit.cogsInr) : 'Unavailable'}
              </strong>
            </div>

            <div className="p-3 rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC]">
              <span className="text-[10px] font-semibold uppercase text-[#64748B] block">
                Gross Profit (Est.)
              </span>
              <strong
                className={`font-mono text-sm tabular-nums mt-1 block ${
                  profit.grossProfitInr !== null ? 'text-[#16A34A]' : 'text-[#D97706]'
                }`}
              >
                {profit.grossProfitInr !== null ? formatInr(profit.grossProfitInr) : 'Unavailable'}
              </strong>
            </div>

            <div className="p-3 rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC]">
              <span className="text-[10px] font-semibold uppercase text-[#64748B] block">
                Gross Margin %
              </span>
              <strong className="font-mono text-sm text-[#111827] tabular-nums mt-1 block">
                {grossMarginPct !== null ? `${grossMarginPct}%` : 'Unavailable'}
              </strong>
            </div>

            <div className="p-3 rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC]">
              <span className="text-[10px] font-semibold uppercase text-[#64748B] block">
                Discounts
              </span>
              <strong className="font-mono text-sm text-[#D97706] tabular-nums mt-1 block">
                -{formatInr(data.overview.totalDiscountsInr)}
              </strong>
            </div>

            <div className="p-3 rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC]">
              <span className="text-[10px] font-semibold uppercase text-[#64748B] block">
                Refunds
              </span>
              <strong className="font-mono text-sm text-[#DC2626] tabular-nums mt-1 block">
                -{formatInr(data.overview.totalRefundsInr)}
              </strong>
            </div>
          </div>

          {!profit.calculable ? (
            <div className="p-3.5 rounded-[8px] border border-[#D97706]/35 bg-[#D97706]/8 text-xs text-[#92400E] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#D97706]" />
              <span>
                {profit.reasonIfUnavailable ||
                  'Complete COGS & operating expense entries are required before displaying operating profit.'}
              </span>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1 text-xs">
              {[
                {
                  label: 'Net Revenue',
                  val: data.overview.netRevenueInr,
                  color: 'bg-[#0A84FF]',
                },
                {
                  label: 'Product COGS',
                  val: profit.cogsInr ?? 0,
                  color: 'bg-[#101820]',
                },
                {
                  label: 'Recorded OpEx (Excl. Unrecorded)',
                  val: profit.recordedOperatingExpensesInr ?? 0,
                  color: 'bg-[#D97706]',
                },
                {
                  label: 'Est. Operating Profit',
                  val: profit.estimatedOperatingProfitInr ?? 0,
                  color:
                    (profit.estimatedOperatingProfitInr ?? 0) >= 0
                      ? 'bg-[#16A34A]'
                      : 'bg-[#DC2626]',
                },
              ].map((bar) => (
                <div key={bar.label} className="space-y-1.5">
                  <div className="flex justify-between font-mono text-[11px]">
                    <span className="text-[#475569] truncate pr-2">{bar.label}</span>
                    <strong className="text-[#111827] tabular-nums">{formatInr(bar.val)}</strong>
                  </div>
                  <div className="h-2 bg-[#F1F5F9] rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${bar.color}`}
                      style={{
                        width: `${Math.max(4, Math.round((Math.max(0, bar.val) / maxBarBase) * 100))}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </SectionCard>
  );
}

export function AnalyticsProductCategoryPanel({
  data,
  canSeeCost,
  canSeeFinancialDetails,
}: {
  data: SellingGstDashboardData;
  canSeeCost: boolean;
  canSeeFinancialDetails: boolean;
}) {
  const [sortKey, setSortKey] = useState<'netSales' | 'units' | 'grossProfit'>('netSales');

  const productsRestricted = data.sectionStatus?.products?.status === 'restricted';
  const productsUnavailable = data.sectionStatus?.products?.status === 'unavailable';

  const categoryPerf = useMemo(
    () => computeCategoryPerformance(data.productRows, canSeeCost && canSeeFinancialDetails),
    [data.productRows, canSeeCost, canSeeFinancialDetails]
  );

  const sortedTopProducts = useMemo(() => {
    const copy = [...data.productRows];
    copy.sort((a, b) => {
      if (sortKey === 'units') return b.unitsSold - a.unitsSold;
      if (sortKey === 'grossProfit') {
        return (b.estimatedGrossProfitInr ?? -Infinity) - (a.estimatedGrossProfitInr ?? -Infinity);
      }
      return b.netSalesInr - a.netSalesInr;
    });
    return copy.slice(0, 6);
  }, [data.productRows, sortKey]);

  const { lowProducts } = useMemo(
    () => computeProductRankings(data.productRows),
    [data.productRows]
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Product Performance Table */}
      <SectionCard
        eyebrow="CATALOG TELEMETRY"
        title="Product Performance"
        action={
          !productsRestricted &&
          data.productRows.length > 0 && (
            <label className="inline-flex items-center gap-1.5 text-xs">
              <ArrowUpDown className="w-3.5 h-3.5 text-[#64748B]" />
              <select
                value={sortKey}
                onChange={(e) =>
                  setSortKey(e.target.value as 'netSales' | 'units' | 'grossProfit')
                }
                aria-label="Sort product performance"
                className="px-2.5 py-1 bg-white border border-[#E2E8F0] rounded-[6px] text-xs font-medium text-[#111827]"
              >
                <option value="netSales">Top Net Sales</option>
                <option value="units">Most Units Sold</option>
                {canSeeFinancialDetails && canSeeCost && (
                  <option value="grossProfit">Highest Est. Profit</option>
                )}
              </select>
            </label>
          )
        }
        className="lg:col-span-7"
      >
        {productsRestricted ? (
          <p className="text-xs text-[#64748B] py-4">
            Product finance performance requires `products:read` or `analytics:financial_details`.
          </p>
        ) : productsUnavailable ? (
          <p className="text-xs text-[#DC2626] py-4">
            {data.sectionStatus?.products?.message || 'Product performance endpoint unavailable.'}
          </p>
        ) : sortedTopProducts.length === 0 ? (
          <p className="text-xs text-[#64748B] py-6">
            No product sales rows recorded for the selected period.
          </p>
        ) : (
          <div className="space-y-4">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E2E8F0] text-[10px] font-semibold uppercase tracking-[0.07em] text-[#64748B]">
                    <th className="py-2 pr-2">Product</th>
                    <th className="py-2 px-2">Category</th>
                    <th className="py-2 px-2 text-right">Units</th>
                    <th className="py-2 px-2 text-right">Net Sales</th>
                    <th className="py-2 px-2 text-right">Discounts</th>
                    <th className="py-2 px-2 text-right">Returns</th>
                    {canSeeCost && canSeeFinancialDetails && (
                      <th className="py-2 pl-2 text-right">Est. Profit</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {sortedTopProducts.map((row) => (
                    <tr key={row.productId} className="hover:bg-[#F8FAFC]">
                      <td className="py-2.5 pr-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <MediaThumb
                            src={row.imageUrl}
                            alt={row.name}
                            fallbackCode={row.sku}
                            sizeClass="w-8 h-8"
                          />
                          <div className="min-w-0">
                            <Link
                              to={`/products?q=${encodeURIComponent(row.sku)}`}
                              className="inline-flex items-center gap-1 font-semibold text-[#111827] hover:text-[#0A84FF] truncate max-w-[175px]"
                            >
                              <span className="truncate">{row.name}</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </Link>
                            <div className="font-mono text-[10px] text-[#64748B]">{row.sku}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-2 uppercase font-mono text-[10px] text-[#475569]">
                        {row.category}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums font-semibold text-[#111827]">
                        {row.unitsSold}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums font-bold text-[#111827]">
                        {formatInr(row.netSalesInr)}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#D97706]">
                        -{formatInr(row.discountsInr)}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#64748B]">
                        {row.returnQty}
                      </td>
                      {canSeeCost && canSeeFinancialDetails && (
                        <td className="py-2.5 pl-2 text-right font-mono tabular-nums font-semibold text-[#16A34A]">
                          {row.estimatedGrossProfitInr !== null
                            ? formatInr(row.estimatedGrossProfitInr)
                            : 'Unavailable'}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {lowProducts.length > 0 && (
              <div className="pt-3 border-t border-[#E2E8F0] space-y-2">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#64748B]">
                  <TrendingDown className="w-3.5 h-3.5 text-[#D97706]" />
                  Lowest Net Sales in Active Reporting Window
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  {lowProducts.map((lp) => (
                    <Link
                      key={lp.productId}
                      to={`/products?q=${encodeURIComponent(lp.sku)}`}
                      className="p-2.5 rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#0A84FF] transition-colors"
                    >
                      <div className="font-semibold text-[#111827] truncate">{lp.name}</div>
                      <div className="font-mono text-[10px] text-[#64748B] mt-0.5 tabular-nums">
                        {formatInr(lp.netSalesInr)} · {lp.unitsSold} units
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </SectionCard>

      {/* Category Contribution Bars */}
      <SectionCard
        eyebrow="CATEGORY CONTRIBUTION"
        title="Sales by Category"
        action={<BarChart3 className="w-4 h-4 text-[#0A84FF]" />}
        className="lg:col-span-5"
      >
        {productsRestricted ? (
          <p className="text-xs text-[#64748B] py-4">Category share restricted for current role.</p>
        ) : categoryPerf.length === 0 ? (
          <p className="text-xs text-[#64748B] py-6">No category sales recorded in period.</p>
        ) : (
          <div className="space-y-3 text-xs">
            {categoryPerf.map((cat) => (
              <div key={cat.category} className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono uppercase font-semibold text-[#111827]">
                    {cat.category}
                  </span>
                  <span className="font-mono text-[11px] text-[#475569] tabular-nums">
                    {formatInr(cat.netSalesInr)} ({cat.sharePercent}%) · {cat.unitsSold} u
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[#F1F5F9] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#0A84FF]"
                    style={{ width: `${Math.max(4, cat.sharePercent)}%` }}
                  />
                </div>
                {cat.grossMarginPercent !== null && (
                  <div className="text-[10px] font-mono text-[#16A34A] text-right tabular-nums">
                    Est. Gross Margin: {cat.grossMarginPercent}% ({formatInr(cat.grossProfitInr ?? 0)})
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  );
}

export function AnalyticsPaymentReturnsPanel({
  data,
}: {
  data: SellingGstDashboardData;
}) {
  const ordersRestricted = data.sectionStatus?.orders?.status === 'restricted';
  const payment = useMemo(() => computePaymentPerformance(data), [data]);
  const totalUnitsSold = data.productSalesSummary.unitsSold;
  const totalReturnedUnits = data.productRows.reduce((s, r) => s + r.returnQty, 0);
  const returnRatePct =
    totalUnitsSold !== null && totalUnitsSold > 0
      ? Number(((totalReturnedUnits / totalUnitsSold) * 100).toFixed(1))
      : null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Payment Performance */}
      <SectionCard
        eyebrow="SETTLEMENT & COD DISTINCTION"
        title="Payment Performance"
        action={<CreditCard className="w-4 h-4 text-[#0A84FF]" />}
        className="lg:col-span-7"
      >
        {ordersRestricted ? (
          <p className="text-xs text-[#64748B] py-4">
            Order payment settlement metrics require `orders:read` or `analytics:financial_details`.
          </p>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC]">
                <span className="text-[10px] uppercase font-semibold text-[#15803D] block">
                  Paid Transactions
                </span>
                <strong className="font-mono text-sm text-[#111827] tabular-nums block mt-1">
                  {payment.paidCount} ({formatInr(payment.paidAmountInr)})
                </strong>
              </div>
              <div className="p-3 rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC]">
                <span className="text-[10px] uppercase font-semibold text-[#B45309] block">
                  Pending / Uncollected
                </span>
                <strong className="font-mono text-sm text-[#111827] tabular-nums block mt-1">
                  {payment.pendingCount} ({formatInr(payment.pendingAmountInr)})
                </strong>
              </div>
              <div className="p-3 rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC]">
                <span className="text-[10px] uppercase font-semibold text-[#B91C1C] block">
                  Failed / Refunded
                </span>
                <strong className="font-mono text-sm text-[#111827] tabular-nums block mt-1">
                  {payment.failedCount + payment.refundedCount} (
                  {formatInr(payment.failedAmountInr + payment.refundedAmountInr)})
                </strong>
              </div>
              <div className="p-3 rounded-[8px] border border-[#E2E8F0] bg-white">
                <span className="text-[10px] uppercase font-semibold text-[#64748B] block">
                  Prepaid Orders
                </span>
                <strong className="font-mono text-sm text-[#111827] tabular-nums block mt-1">
                  {payment.prepaidCount} ({formatInr(payment.prepaidAmountInr)})
                </strong>
              </div>
              <div className="p-3 rounded-[8px] border border-[#E2E8F0] bg-white sm:col-span-2">
                <span className="text-[10px] uppercase font-semibold text-[#64748B] block">
                  COD Orders (Collected vs Placed)
                </span>
                <strong className="font-mono text-sm text-[#111827] tabular-nums block mt-1">
                  {payment.codCollectedCount}/{payment.codCount} collected ·{' '}
                  {formatInr(payment.codCollectedAmountInr)} settled
                </strong>
              </div>
            </div>

            {payment.channels.length > 0 ? (
              <div className="space-y-2 pt-2 border-t border-[#E2E8F0] text-xs">
                <div className="text-[10px] font-semibold uppercase tracking-[0.07em] text-[#64748B]">
                  Gateway Channel Mix
                </div>
                {payment.channels.map((ch) => (
                  <div key={ch.method} className="space-y-1">
                    <div className="flex justify-between font-mono text-[11px] tabular-nums">
                      <span className="font-medium text-[#111827]">
                        {ch.method} ({ch.ordersCount} orders)
                      </span>
                      <span className="text-[#475569]">
                        {formatInr(ch.amountInr)} ({ch.sharePercent}%)
                      </span>
                    </div>
                    <div className="h-1.5 bg-[#F1F5F9] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#0A84FF] rounded-full"
                        style={{ width: `${ch.sharePercent}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-[#64748B]">
                Channel mix aggregates appear automatically once Cashfree settlement method splits are returned by backend.
              </p>
            )}
          </div>
        )}
      </SectionCard>

      {/* Returns & Refunds Summary */}
      <SectionCard
        eyebrow="RETURNS & CREDIT NOTES"
        title="Returns & Refunds Impact"
        action={<RotateCcw className="w-4 h-4 text-[#DC2626]" />}
        className="lg:col-span-5"
      >
        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC]">
              <span className="text-[10px] uppercase font-semibold text-[#64748B] block">
                Total Refunds Issued
              </span>
              <strong className="font-mono text-sm text-[#DC2626] tabular-nums block mt-1">
                -{formatInr(data.overview.totalRefundsInr)}
              </strong>
            </div>
            <div className="p-3 rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC]">
              <span className="text-[10px] uppercase font-semibold text-[#64748B] block">
                Units Returned
              </span>
              <strong className="font-mono text-sm text-[#111827] tabular-nums block mt-1">
                {data.sectionStatus?.products?.status === 'ok'
                  ? `${totalReturnedUnits} ${returnRatePct !== null ? `(${returnRatePct}%)` : ''}`
                  : 'Unavailable'}
              </strong>
            </div>
          </div>

          <div className="p-3 rounded-[8px] border border-[#E2E8F0] bg-white space-y-1.5">
            <div className="flex justify-between">
              <span className="text-[#475569]">GST Credit Note Reversals</span>
              <span className="font-mono font-semibold text-[#111827] tabular-nums">
                {data.gstSummary.gstOnRefundsCreditNotesInr !== null
                  ? `-${formatInr(data.gstSummary.gstOnRefundsCreditNotesInr)}`
                  : 'Unavailable'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#475569]">Discounts Deducted</span>
              <span className="font-mono font-semibold text-[#D97706] tabular-nums">
                -{formatInr(data.overview.totalDiscountsInr)}
              </span>
            </div>
          </div>

          <p className="text-[11px] text-[#64748B] leading-relaxed">
            Requested refunds awaiting Cashfree completion remain separate from settled refund outflows. Inspect individual claims in{' '}
            <Link to="/returns" className="text-[#0A84FF] font-semibold hover:underline">
              Returns &amp; Exchanges
            </Link>
            .
          </p>
        </div>
      </SectionCard>
    </div>
  );
}
