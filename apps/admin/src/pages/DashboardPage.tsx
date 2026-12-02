import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  Boxes,
  Calendar,
  Clock,
  IndianRupee,
  PackageCheck,
  RefreshCcw,
  ShoppingBag,
  TrendingUp,
  Truck,
  Users,
} from 'lucide-react';
import { PageHeader, StatCard, StatusBadge } from '@/components/common/AdminPrimitives';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { useAdminStore } from '@/context/AdminStoreContext';
import {
  FINANCIAL_BREAKDOWN_BY_RANGE,
  REVENUE_TRENDS_30D,
} from '@/fixtures/adminFixtures';
import { formatInr } from '@/utils/format';

type DatePreset = 'today' | '7d' | '30d' | 'month' | 'custom';

export function DashboardPage() {
  const { session, hasPermission } = useAdminAuth();
  const { orders, products, customers, preOrders, drops, returns, activityLogs } =
    useAdminStore();

  const [datePreset, setDatePreset] = useState<DatePreset>('30d');
  const [customStart, setCustomStart] = useState('2026-11-15');
  const [customEnd, setCustomEnd] = useState('2026-12-02');

  const kpis = useMemo(() => {
    const pendingOrders = orders.filter((o) => o.orderStatus === 'pending').length;
    const shippedOrders = orders.filter((o) => o.orderStatus === 'shipped').length;
    const deliveredOrders = orders.filter((o) => o.orderStatus === 'delivered').length;

    let lowStockProducts = 0;
    let outOfStockProducts = 0;
    products.forEach((p) => {
      const hasOos = p.variants.some((v) => v.stockQty === 0);
      const hasLow = p.variants.some((v) => v.stockQty > 0 && v.stockQty <= v.lowStockThreshold);
      if (hasOos) outOfStockProducts += 1;
      if (hasLow) lowStockProducts += 1;
    });

    const activePreOrders = preOrders.filter(
      (p) => p.status === 'Open' || p.status === 'Fulfillment'
    ).length;
    const upcomingDrops = drops.filter((d) => d.phase === 'upcoming').length;

    return {
      totalOrders: orders.length,
      pendingOrders,
      shippedOrders,
      deliveredOrders,
      totalCustomers: customers.length,
      lowStockProducts,
      outOfStockProducts,
      activePreOrders,
      upcomingDrops,
      refundsAndReturns: returns.length,
    };
  }, [customers.length, drops, orders, preOrders, products, returns.length]);

  const financial = useMemo(() => {
    if (datePreset === 'custom') {
      return {
        periodLabel: `Custom Range (${customStart} to ${customEnd} IST)`,
        grossSalesInr: 412600,
        discountsInr: 18400,
        refundsInr: 11490,
        netRevenueInr: 382710,
        productCostInr: null,
        shippingCostInr: null,
        otherExpensesInr: null,
        estimatedGrossProfitInr: null,
        costCoverageNote:
          'Custom range financial reconciliation requires backend COGS & ledger query (`/api/v1/admin/analytics/profit`). Profit cannot yet be calculated from revenue alone.',
      };
    }
    return FINANCIAL_BREAKDOWN_BY_RANGE[datePreset];
  }, [customEnd, customStart, datePreset]);

  const lowStockAlerts = useMemo(() => {
    return products
      .flatMap((p) =>
        p.variants
          .filter((v) => v.stockQty <= v.lowStockThreshold)
          .map((v) => ({
            productId: p.id,
            productName: p.name,
            sku: v.sku,
            size: v.size,
            stockQty: v.stockQty,
            threshold: v.lowStockThreshold,
          }))
      )
      .slice(0, 6);
  }, [products]);

  const bestSelling = useMemo(() => {
    return [
      { id: 'prod-vdy-16', name: 'Kuro Fisherman Ribbed Sweater', units: 28, revenueInr: 321720 },
      { id: 'prod-vdy-15', name: 'Vortex Insulated Puffer Jacket', units: 19, revenueInr: 417810 },
      { id: 'prod-vdy-01', name: 'Kuro Architectural Blazer', units: 14, revenueInr: 265860 },
      { id: 'prod-vdy-07', name: 'Apex Structured Interlock Hoodie', units: 24, revenueInr: 167760 },
    ];
  }, []);

  const maxRev = Math.max(...REVENUE_TRENDS_30D.map((t) => t.revenueInr), 1);
  const maxOrd = Math.max(...REVENUE_TRENDS_30D.map((t) => t.ordersCount), 1);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`OPERATIONS OVERVIEW · ${session.role}`}
        title="Executive Dashboard"
        description="Live operational overview across VIDEYA orders, size-wise inventory, pre-orders, drops, and separated revenue vs cost telemetry."
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['today', 'Today'],
                ['7d', 'Last 7 Days'],
                ['30d', 'Last 30 Days'],
                ['month', 'This Month'],
                ['custom', 'Custom Range'],
              ] as Array<[DatePreset, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setDatePreset(key)}
                className={`px-3 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] border rounded-sharp transition-colors cursor-pointer ${
                  datePreset === key
                    ? 'bg-[#DB0D75] border-[#DB0D75] text-white'
                    : 'bg-white border-[var(--border-subtle)] text-[#134371] hover:border-[#DB0D75]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        }
      />

      {datePreset === 'custom' && (
        <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-3.5 flex flex-wrap items-center gap-3 text-xs">
          <Calendar className="w-4 h-4 text-[#DB0D75]" />
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] font-semibold">
            IST DATE WINDOW:
          </span>
          <input
            type="date"
            aria-label="Custom start date"
            value={customStart}
            onChange={(e) => setCustomStart(e.target.value)}
            className="px-2.5 py-1 border border-[var(--border-strong)] rounded-sharp font-mono text-xs"
          />
          <span className="font-mono text-xs">to</span>
          <input
            type="date"
            aria-label="Custom end date"
            value={customEnd}
            onChange={(e) => setCustomEnd(e.target.value)}
            className="px-2.5 py-1 border border-[var(--border-strong)] rounded-sharp font-mono text-xs"
          />
        </div>
      )}

      {/* 11 Required Business KPI Cards */}
      <section aria-label="Key Business Metrics" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Total Revenue (Net)"
          value={formatInr(financial.netRevenueInr)}
          subtext={`Gross: ${formatInr(financial.grossSalesInr)} · Not profit`}
          accent
          icon={<IndianRupee className="w-4 h-4" />}
        />
        <StatCard
          label="Total Orders"
          value={kpis.totalOrders}
          subtext={`${kpis.pendingOrders} pending confirmation`}
          icon={<ShoppingBag className="w-4 h-4" />}
        />
        <StatCard
          label="Pending Orders"
          value={kpis.pendingOrders}
          subtext="Awaiting confirmation"
          accent={kpis.pendingOrders > 0}
          icon={<Clock className="w-4 h-4" />}
        />
        <StatCard
          label="Orders Shipped"
          value={kpis.shippedOrders}
          subtext="In courier transit"
          icon={<Truck className="w-4 h-4" />}
        />
        <StatCard
          label="Orders Delivered"
          value={kpis.deliveredOrders}
          subtext="Completed fulfillments"
          icon={<PackageCheck className="w-4 h-4" />}
        />
        <StatCard
          label="Total Customers"
          value={kpis.totalCustomers}
          subtext="Registered profiles (masked PII)"
          icon={<Users className="w-4 h-4" />}
        />
        <StatCard
          label="Low-Stock Products"
          value={kpis.lowStockProducts}
          subtext="At or below threshold"
          accent={kpis.lowStockProducts > 0}
          icon={<AlertTriangle className="w-4 h-4" />}
        />
        <StatCard
          label="Out-of-Stock Products"
          value={kpis.outOfStockProducts}
          subtext="Products with zero-qty sizes"
          accent={kpis.outOfStockProducts > 0}
          icon={<Boxes className="w-4 h-4" />}
        />
        <StatCard
          label="Active Pre-Orders"
          value={kpis.activePreOrders}
          subtext="Open or in production"
          icon={<TrendingUp className="w-4 h-4" />}
        />
        <StatCard
          label="Upcoming Drops"
          value={kpis.upcomingDrops}
          subtext="Scheduled in IST"
          icon={<Calendar className="w-4 h-4" />}
        />
        <StatCard
          label="Refunds & Returns"
          value={kpis.refundsAndReturns}
          subtext="Active exchange / refund queue"
          icon={<RefreshCcw className="w-4 h-4" />}
        />
        <div className="bg-[#134371] text-white border border-[#134371] rounded-arch p-4 flex flex-col justify-between gap-2 card-elevation">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] tracking-[0.16em] uppercase text-[#D8E2EB] font-semibold">
              PROFIT DISCLOSURE ({financial.periodLabel})
            </span>
            <StatusBadge label="REVENUE ≠ PROFIT" tone="fuchsia" />
          </div>
          <div>
            <p className="font-editorial text-xl font-bold">
              {financial.estimatedGrossProfitInr !== null &&
              hasPermission('analytics:financial_details')
                ? `Est. ${formatInr(financial.estimatedGrossProfitInr)}`
                : 'Unavailable / Restricted'}
            </p>
            <p className="text-[11px] text-[#D8E2EB] mt-1 leading-snug">
              {hasPermission('analytics:financial_details')
                ? financial.costCoverageNote
                : 'Financial cost & gross profit details require OWNER permission.'}
            </p>
          </div>
        </div>
      </section>

      {/* Trend Charts: Revenue vs Order Volume */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 card-elevation">
          <div className="flex items-center justify-between mb-4">
            <div>
              <span className="eyebrow-label text-[#DB0D75] font-semibold">WEEKLY TELEMETRY</span>
              <h2 className="text-lg font-bold text-[#134371] uppercase mt-0.5">
                Revenue Trend (INR)
              </h2>
            </div>
            <Link
              to="/analytics"
              className="font-mono text-[11px] uppercase text-[#134371] hover:text-[#DB0D75] inline-flex items-center gap-1"
            >
              FULL ANALYTICS <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="space-y-3">
            {REVENUE_TRENDS_30D.map((pt) => {
              const widthPct = Math.max(8, Math.round((pt.revenueInr / maxRev) * 100));
              return (
                <div key={pt.label} className="space-y-1">
                  <div className="flex justify-between text-xs font-mono">
                    <span className="text-[#134371] font-medium">{pt.label}</span>
                    <span className="font-semibold">{formatInr(pt.revenueInr)}</span>
                  </div>
                  <div className="h-2.5 bg-[#D8E2EB] rounded-sharp overflow-hidden">
                    <div
                      className="h-full bg-[#134371]"
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 card-elevation">
          <div className="flex items-center justify-between mb-4">
            <div>
              <span className="eyebrow-label text-[#DB0D75] font-semibold">FULFILLMENT VOLUME</span>
              <h2 className="text-lg font-bold text-[#134371] uppercase mt-0.5">
                Order Trend (Count)
              </h2>
            </div>
            <Link
              to="/orders"
              className="font-mono text-[11px] uppercase text-[#134371] hover:text-[#DB0D75] inline-flex items-center gap-1"
            >
              ALL ORDERS <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="space-y-3">
            {REVENUE_TRENDS_30D.map((pt) => {
              const widthPct = Math.max(8, Math.round((pt.ordersCount / maxOrd) * 100));
              return (
                <div key={pt.label} className="space-y-1">
                  <div className="flex justify-between text-xs font-mono">
                    <span className="text-[#134371] font-medium">{pt.label}</span>
                    <span className="font-semibold">{pt.ordersCount} orders</span>
                  </div>
                  <div className="h-2.5 bg-[#D8E2EB] rounded-sharp overflow-hidden">
                    <div
                      className="h-full bg-[#DB0D75]"
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Operational Lists Grid */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Recent Orders */}
        <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 card-elevation lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-[#134371] uppercase">Recent Orders</h2>
            <Link
              to="/orders"
              className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#DB0D75] font-semibold"
            >
              MANAGE ORDERS →
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] font-mono text-[10px] uppercase text-[var(--ink-muted)]">
                  <th className="py-2 pr-3">Order</th>
                  <th className="py-2 pr-3">Customer</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Payment</th>
                  <th className="py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {orders.map((ord) => (
                  <tr key={ord.id}>
                    <td className="py-2.5 pr-3 font-mono font-semibold">{ord.orderNumber}</td>
                    <td className="py-2.5 pr-3">{ord.customerName}</td>
                    <td className="py-2.5 pr-3">
                      <StatusBadge
                        label={ord.orderStatus.replace(/_/g, ' ')}
                        tone={ord.orderStatus === 'pending' ? 'fuchsia' : 'ice'}
                      />
                    </td>
                    <td className="py-2.5 pr-3 font-mono uppercase text-[10px]">
                      {ord.paymentStatus}
                    </td>
                    <td className="py-2.5 text-right font-mono font-semibold">
                      {formatInr(ord.totalAmountInr)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Low Stock Alerts */}
        <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 card-elevation">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-[#134371] uppercase">Low-Stock Alerts</h2>
            <Link
              to="/inventory"
              className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#DB0D75] font-semibold"
            >
              ADJUST →
            </Link>
          </div>
          <ul className="space-y-2.5">
            {lowStockAlerts.map((item) => (
              <li
                key={item.sku}
                className="p-2.5 bg-[#D8E2EB]/35 border border-[var(--border-subtle)] rounded-sharp flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-[#134371] truncate">{item.productName}</p>
                  <p className="font-mono text-[10px] text-[var(--ink-muted)]">
                    {item.sku} · Size {item.size}
                  </p>
                </div>
                <StatusBadge
                  label={item.stockQty === 0 ? 'OUT OF STOCK' : `${item.stockQty} LEFT`}
                  tone={item.stockQty === 0 ? 'fuchsia' : 'navy'}
                />
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Best Selling + Upcoming Drops + Recent Activity */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 card-elevation">
          <h2 className="text-base font-bold text-[#134371] uppercase mb-3">Best-Selling Products</h2>
          <ul className="space-y-2.5 text-xs">
            {bestSelling.map((prod) => (
              <li
                key={prod.id}
                className="flex items-center justify-between pb-2 border-b border-[var(--border-subtle)] last:border-b-0 last:pb-0"
              >
                <div className="min-w-0 pr-2">
                  <p className="font-semibold truncate">{prod.name}</p>
                  <p className="font-mono text-[10px] text-[var(--ink-muted)]">{prod.units} units</p>
                </div>
                <span className="font-mono font-semibold shrink-0">{formatInr(prod.revenueInr)}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 card-elevation">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-bold text-[#134371] uppercase">Drop Schedule (IST)</h2>
            <Link to="/collections" className="font-mono text-[10px] text-[#DB0D75] font-semibold">
              SCHEDULER →
            </Link>
          </div>
          <ul className="space-y-2.5 text-xs">
            {drops.map((d) => (
              <li
                key={d.id}
                className="p-2.5 border border-[var(--border-subtle)] rounded-sharp space-y-1"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] font-bold">{d.code}</span>
                  <StatusBadge
                    label={d.phase}
                    tone={d.phase === 'live' ? 'fuchsia' : d.phase === 'upcoming' ? 'navy' : 'ice'}
                  />
                </div>
                <p className="font-semibold text-[#134371]">{d.title}</p>
                <p className="font-mono text-[10px] text-[var(--ink-muted)]">
                  Launch: {d.launchDateIst.replace('T', ' ')} IST
                </p>
              </li>
            ))}
          </ul>
        </div>

        <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 card-elevation">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-bold text-[#134371] uppercase">Recent Admin Activity</h2>
            <Link to="/activity-logs" className="font-mono text-[10px] text-[#DB0D75] font-semibold">
              ALL LOGS →
            </Link>
          </div>
          <ul className="space-y-2.5 text-xs">
            {activityLogs.slice(0, 5).map((log) => (
              <li
                key={log.id}
                className="pb-2 border-b border-[var(--border-subtle)] last:border-b-0 last:pb-0"
              >
                <p className="font-semibold text-[#134371]">{log.action}</p>
                <p className="text-[11px] text-[var(--ink-secondary)]">{log.resourceLabel}</p>
                <p className="font-mono text-[10px] text-[var(--ink-muted)] mt-0.5">
                  {log.adminName} · {log.timestampIst}
                </p>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
