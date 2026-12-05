import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3, ShieldAlert } from 'lucide-react';
import {
  EmptyState,
  PageHeader,
  PermissionRequired,
  StatCard,
  StatusBadge,
} from '@/components/common/AdminPrimitives';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { FINANCIAL_BREAKDOWN_BY_RANGE } from '@/fixtures/adminFixtures';
import { isDevFixtureModeEnabled } from '@/services/adminApiClient';
import { formatInr } from '@/utils/format';

export function AnalyticsPage() {
  return (
    <PermissionRequired permission="analytics:read">
      <AnalyticsContent />
    </PermissionRequired>
  );
}

function AnalyticsContent() {
  const { hasPermission } = useAdminAuth();
  const canSeeFinancials = hasPermission('analytics:financial_details');
  const [range, setRange] = useState<'today' | '7d' | '30d' | 'month'>('30d');
  const usingDevFixtures = import.meta.env.DEV && isDevFixtureModeEnabled();

  if (!usingDevFixtures) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="REVENUE VS COST TRANSPARENCY"
          title="Analytics & Profit Ledger"
          description="Live analytics & profit ledger are served via Selling & GST Count (/api/v1/admin/finance/*)."
        />
        <div className="bg-white border border-[var(--border-strong)] rounded-arch p-6 space-y-3">
          <EmptyState
            title="Live Financial Analytics Available in Selling & GST Count"
            message="Static development fixtures are disabled in production. Use Selling & GST Count for verified API totals."
          />
          <div className="flex justify-center">
            <Link
              to="/selling-gst"
              className="px-4 py-2 bg-[#134371] hover:bg-[#DB0D75] text-white font-mono text-xs uppercase rounded-sharp"
            >
              Open Selling &amp; GST Count
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const data = FINANCIAL_BREAKDOWN_BY_RANGE[range];

  const collectionsPerf = [
    { name: 'Winterwear Archive', revenueInr: 418900, orders: 19 },
    { name: 'Contemporary Tailoring', revenueInr: 221400, orders: 12 },
    { name: 'Minimalist Streetwear', revenueInr: 102550, orders: 10 },
  ];
  const maxColRev = Math.max(1, ...collectionsPerf.map((c) => c.revenueInr));

  const monthlyComparison = [
    { month: 'October 2026', grossInr: 584200, netInr: 539100 },
    { month: 'November 2026', grossInr: 685670, netInr: 628900 },
    { month: 'December 2026 (MTD)', grossInr: 108450, netInr: 104250 },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="REVENUE VS COST TRANSPARENCY"
        title="Analytics & Profit Ledger"
        description="Strict separation between gross sales, discounts, refunds, net revenue, product COGS, freight, and estimated profit. Missing expense data never fabricates profit."
        actions={
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['today', 'Today'],
                ['7d', 'Last 7 Days'],
                ['30d', 'Last 30 Days'],
                ['month', 'This Month'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setRange(k)}
                className={`px-3 py-1.5 font-mono text-[10px] uppercase border rounded-sharp cursor-pointer ${
                  range === k
                    ? 'bg-[#DB0D75] border-[#DB0D75] text-white font-bold'
                    : 'bg-white border-[var(--border-subtle)] text-[#134371]'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        }
      />

      {/* Revenue Waterfall */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Gross Sales" value={formatInr(data.grossSalesInr)} subtext={data.periodLabel} />
        <StatCard label="Discounts Deducted" value={`-${formatInr(data.discountsInr)}`} />
        <StatCard label="Refunds Issued" value={`-${formatInr(data.refundsInr)}`} accent={data.refundsInr > 0} />
        <StatCard
          label="Net Revenue (Not Profit)"
          value={formatInr(data.netRevenueInr)}
          subtext="Gross - Discounts - Refunds"
          accent
          icon={<BarChart3 className="w-4 h-4" />}
        />
      </div>

      {/* Separated Cost & Profit Disclosure */}
      <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-6 space-y-4 card-elevation">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
          <div>
            <h2 className="text-lg font-bold text-[#134371] uppercase">
              Cost Breakdown & Estimated Gross Profit
            </h2>
            <p className="text-xs text-[var(--ink-secondary)] mt-0.5">{data.costCoverageNote}</p>
          </div>
          <StatusBadge
            label={data.estimatedGrossProfitInr === null ? 'COST DATA INCOMPLETE' : 'ESTIMATED MARGIN'}
            tone="fuchsia"
          />
        </div>

        {!canSeeFinancials ? (
          <div className="p-4 bg-[#D8E2EB]/40 border border-[#DB0D75]/40 rounded-sharp flex items-center gap-2.5 text-xs">
            <ShieldAlert className="w-4 h-4 text-[#DB0D75]" />
            <span>
              Product COGS, shipping expenses, and profit estimates are restricted to OWNER role permissions.
            </span>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 bg-[#D8E2EB]/35 rounded-sharp">
              <span className="eyebrow-label text-[var(--ink-muted)] block">PRODUCT COST (COGS)</span>
              <strong className="font-editorial text-xl text-[#134371] block mt-1">
                {data.productCostInr !== null ? formatInr(data.productCostInr) : 'UNAVAILABLE (MISSING SKUS)'}
              </strong>
            </div>
            <div className="p-4 bg-[#D8E2EB]/35 rounded-sharp">
              <span className="eyebrow-label text-[var(--ink-muted)] block">SHIPPING EXPENSE</span>
              <strong className="font-editorial text-xl text-[#134371] block mt-1">
                {data.shippingCostInr !== null ? formatInr(data.shippingCostInr) : 'UNAVAILABLE (PENDING BILLING)'}
              </strong>
            </div>
            <div className="p-4 bg-[#D8E2EB]/35 rounded-sharp">
              <span className="eyebrow-label text-[var(--ink-muted)] block">OTHER EXPENSES</span>
              <strong className="font-editorial text-xl text-[#134371] block mt-1">
                {data.otherExpensesInr !== null ? formatInr(data.otherExpensesInr) : 'NOT RECORDED'}
              </strong>
            </div>
            <div className="p-4 bg-[#134371] text-white rounded-sharp">
              <span className="eyebrow-label text-[#D8E2EB] block">ESTIMATED GROSS PROFIT</span>
              <strong className="font-editorial text-xl text-white block mt-1">
                {data.estimatedGrossProfitInr !== null
                  ? `${formatInr(data.estimatedGrossProfitInr)} (Est.)`
                  : 'CANNOT CALCULATE YET'}
              </strong>
            </div>
          </div>
        )}
      </div>

      {/* Collection Performance + Monthly Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 card-elevation">
          <h2 className="text-base font-bold text-[#134371] uppercase mb-3">
            Best-Performing Collections
          </h2>
          <ul className="space-y-3 text-xs">
            {collectionsPerf.map((c) => (
              <li key={c.name} className="space-y-1">
                <div className="flex justify-between font-mono">
                  <span className="font-bold">{c.name}</span>
                  <span>
                    {formatInr(c.revenueInr)} ({c.orders} orders)
                  </span>
                </div>
                <div className="h-2 bg-[#D8E2EB] rounded-sharp overflow-hidden">
                  <div
                    className="h-full bg-[#DB0D75]"
                    style={{ width: `${Math.round((c.revenueInr / maxColRev) * 100)}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 card-elevation">
          <h2 className="text-base font-bold text-[#134371] uppercase mb-3">Monthly Comparison</h2>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] font-mono text-[10px] uppercase text-[var(--ink-muted)]">
                <th className="py-2">Period</th>
                <th className="py-2 text-right">Gross Sales</th>
                <th className="py-2 text-right">Net Revenue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] font-mono">
              {monthlyComparison.map((m) => (
                <tr key={m.month}>
                  <td className="py-2.5 font-sans font-semibold">{m.month}</td>
                  <td className="py-2.5 text-right">{formatInr(m.grossInr)}</td>
                  <td className="py-2.5 text-right font-bold text-[#134371]">{formatInr(m.netInr)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
