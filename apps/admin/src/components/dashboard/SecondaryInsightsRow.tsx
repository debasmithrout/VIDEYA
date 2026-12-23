import { Link } from 'react-router-dom';
import { ArrowUpRight, Sparkles, Tag, UserCheck, UserPlus, Users } from 'lucide-react';
import {
  EmptyState,
  SectionCard,
  SkeletonBlock,
  StatusBadge,
} from '@/components/common/AdminPrimitives';
import type {
  AdminCollection,
  AdminCustomer,
  AdminProduct,
  DiscountOffer,
  DropScheduleItem,
} from '@/types/admin';
import type { ProductFinanceRow } from '@/types/sellingGst';
import { formatInr } from '@/utils/format';

export interface CustomerActivityCardProps {
  customers: AdminCustomer[];
  totalCustomersOverride?: number | null;
  growthPercent?: number | null;
  usingDevFixtures: boolean;
  canReadCustomers: boolean;
  loading?: boolean;
}

export function CustomerActivityCard({
  customers,
  totalCustomersOverride = null,
  growthPercent = null,
  usingDevFixtures,
  canReadCustomers,
  loading = false,
}: CustomerActivityCardProps) {
  const total = totalCustomersOverride ?? customers.length;
  const returningCount = customers.filter((c) => c.totalOrders > 1).length;
  const newCount = customers.filter((c) => c.totalOrders <= 1).length;
  const hasBreakdown = customers.length > 0;

  return (
    <SectionCard
      eyebrow="AUDIENCE INSIGHTS"
      title="Customer Activity"
      className="h-full flex flex-col justify-between"
      action={
        usingDevFixtures && canReadCustomers ? (
          <Link
            to="/orders"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#0A84FF] hover:text-[#0066CC]"
          >
            Order Directory <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        ) : undefined
      }
    >
      {loading ? (
        <div className="space-y-3 py-2" role="status" aria-label="Loading customer activity">
          <SkeletonBlock className="h-16 w-full rounded-[10px]" />
          <SkeletonBlock className="h-16 w-full rounded-[10px]" />
        </div>
      ) : !canReadCustomers ? (
        <EmptyState
          title="Customer Metrics Restricted"
          message="Your role does not include `customers:read` permission."
        />
      ) : !usingDevFixtures && total === 0 ? (
        <EmptyState
          title="Customer Directory Telemetry Unavailable"
          message="Customer CRM breakdown awaits `/api/v1/admin/customers` integration (masked PII)."
        />
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3.5 rounded-[10px] bg-[#F8FAFC] border border-[#E2E8F0]">
              <div className="flex items-center justify-between text-[#64748B] text-[11px] font-semibold">
                <span>Total Customers</span>
                <Users className="w-4 h-4 text-[#0A84FF]" />
              </div>
              <p className="font-editorial text-2xl font-bold text-[#111827] tabular-nums mt-1.5">
                {total}
              </p>
              <p className="text-[11px] text-[#64748B] mt-0.5">Active verified profiles</p>
            </div>

            <div className="p-3.5 rounded-[10px] bg-[#F8FAFC] border border-[#E2E8F0]">
              <div className="flex items-center justify-between text-[#64748B] text-[11px] font-semibold">
                <span>Customer Growth</span>
                <Sparkles className="w-4 h-4 text-[#16A34A]" />
              </div>
              <p className="font-editorial text-lg font-bold text-[#111827] tabular-nums mt-2">
                {growthPercent !== null
                  ? `${growthPercent >= 0 ? '+' : ''}${growthPercent.toFixed(1)}%`
                  : 'Baseline Pending'}
              </p>
              <p className="text-[11px] text-[#64748B] mt-0.5">
                {growthPercent !== null
                  ? 'vs previous period'
                  : 'Requires historical cohort API'}
              </p>
            </div>
          </div>

          {hasBreakdown ? (
            <div className="grid grid-cols-2 gap-3">
              <div className="flex items-center justify-between p-3 rounded-[10px] border border-[#E2E8F0]">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-8 h-8 rounded-[8px] bg-[#0A84FF]/10 text-[#0A84FF] flex items-center justify-center shrink-0">
                    <UserPlus className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#111827] truncate">New</p>
                    <p className="text-[10px] text-[#64748B]">1 order placed</p>
                  </div>
                </div>
                <strong className="font-editorial text-lg font-bold text-[#111827] tabular-nums">
                  {newCount}
                </strong>
              </div>

              <div className="flex items-center justify-between p-3 rounded-[10px] border border-[#E2E8F0]">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-8 h-8 rounded-[8px] bg-[#16A34A]/10 text-[#16A34A] flex items-center justify-center shrink-0">
                    <UserCheck className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#111827] truncate">Returning</p>
                    <p className="text-[10px] text-[#64748B]">2+ orders</p>
                  </div>
                </div>
                <strong className="font-editorial text-lg font-bold text-[#111827] tabular-nums">
                  {returningCount}
                </strong>
              </div>
            </div>
          ) : (
            <p className="text-[11px] text-[#64748B] bg-[#F8FAFC] border border-[#E2E8F0] rounded-[8px] px-3 py-2">
              New vs returning segmentation unavailable without customer order history list.
            </p>
          )}
        </div>
      )}
    </SectionCard>
  );
}

export interface MarketingPerformanceCardProps {
  collections: AdminCollection[];
  products: AdminProduct[];
  productFinanceRows: ProductFinanceRow[];
  discounts: DiscountOffer[];
  drops: DropScheduleItem[];
  usingDevFixtures: boolean;
  canReadCollections: boolean;
  loading?: boolean;
}

export function MarketingPerformanceCard({
  collections,
  products,
  productFinanceRows,
  discounts,
  drops,
  usingDevFixtures,
  canReadCollections,
  loading = false,
}: MarketingPerformanceCardProps) {
  const collectionPerformance = collections.slice(0, 3).map((col) => {
    const memberIds = new Set(col.productIds);
    const matchingProducts = products.filter(
      (p) => memberIds.has(p.id) || p.collection === col.title
    );
    const matchedFinance = productFinanceRows.filter((r) =>
      matchingProducts.some((p) => p.id === r.productId)
    );
    const revenueInr =
      matchedFinance.length > 0
        ? matchedFinance.reduce((s, r) => s + r.netSalesInr, 0)
        : null;
    const units = matchedFinance.reduce((s, r) => s + r.unitsSold, 0);

    return {
      id: col.id,
      title: col.title,
      published: col.published,
      skuCount: matchingProducts.length || col.productIds.length,
      revenueInr,
      units,
    };
  });

  const maxRev = Math.max(
    1,
    ...collectionPerformance.map((c) => c.revenueInr ?? 0)
  );
  const liveDrops = drops.filter((d) => d.phase === 'live').length;
  const upcomingDrops = drops.filter((d) => d.phase === 'upcoming').length;

  return (
    <SectionCard
      eyebrow="MERCHANDISING & CAMPAIGNS"
      title="Marketing & Collection Performance"
      className="h-full flex flex-col justify-between"
      action={
        canReadCollections ? (
          <Link
            to="/collections"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#0A84FF] hover:text-[#0066CC]"
          >
            Collections &amp; Drops <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        ) : undefined
      }
    >
      {loading ? (
        <div className="space-y-3 py-2" role="status" aria-label="Loading collection performance">
          <SkeletonBlock className="h-12 w-full rounded-[8px]" />
          <SkeletonBlock className="h-12 w-full rounded-[8px]" />
          <SkeletonBlock className="h-12 w-full rounded-[8px]" />
        </div>
      ) : !canReadCollections ? (
        <EmptyState
          title="Collections & Campaign Data Restricted"
          message="Your role does not include `collections:read` permission."
        />
      ) : collectionPerformance.length === 0 ? (
        <EmptyState
          title="Collection Performance Unavailable"
          message="Connect `/api/v1/admin/collections` and `/api/v1/admin/finance/products` to inspect collection and campaign attribution."
        />
      ) : (
        <div className="space-y-4">
          {/* Collection Revenue / Coverage Bars */}
          <div className="space-y-2.5">
            {collectionPerformance.map((col) => {
              const pct =
                col.revenueInr !== null
                  ? Math.max(10, Math.round((col.revenueInr / maxRev) * 100))
                  : 0;
              return (
                <div key={col.id} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-semibold text-[#111827] truncate">{col.title}</span>
                      <StatusBadge
                        label={col.published ? 'LIVE' : 'DRAFT'}
                        tone={col.published ? 'success' : 'neutral'}
                      />
                    </div>
                    <span className="font-mono text-[11px] font-semibold text-[#111827] tabular-nums shrink-0">
                      {col.revenueInr !== null
                        ? `${formatInr(col.revenueInr)} (${col.units} sold)`
                        : `${col.skuCount} SKUs`}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#F1F5F9] overflow-hidden">
                    {col.revenueInr !== null ? (
                      <div
                        className="h-full rounded-full bg-[#0A84FF]"
                        style={{ width: `${pct}%` }}
                      />
                    ) : (
                      <div className="h-full w-1/4 rounded-full bg-[#CBD5E1]" />
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Discount & Drop Campaign Strip */}
          <div className="pt-3 border-t border-[#E2E8F0] grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <div className="p-3 rounded-[10px] bg-[#F8FAFC] border border-[#E2E8F0]">
              <p className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#64748B] flex items-center gap-1.5">
                <Tag className="w-3.5 h-3.5 text-[#0A84FF]" /> Discount Redemptions
              </p>
              {usingDevFixtures && discounts.length > 0 ? (
                <div className="mt-1.5 space-y-1">
                  {discounts.slice(0, 2).map((d) => (
                    <div key={d.id} className="flex items-center justify-between text-[11px]">
                      <span className="font-mono font-semibold text-[#111827]">{d.code}</span>
                      <span className="font-mono text-[#64748B] tabular-nums">
                        {d.usageCount}
                        {d.usageLimit ? ` / ${d.usageLimit}` : ''} uses
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-[#64748B] mt-1">
                  Discount ledger awaits v1.1 `/admin/discounts` API.
                </p>
              )}
            </div>

            <div className="p-3 rounded-[10px] bg-[#F8FAFC] border border-[#E2E8F0]">
              <p className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#64748B]">
                Campaign Windows
              </p>
              <div className="mt-1.5 flex items-center gap-3 text-xs font-medium text-[#111827]">
                <span>
                  <strong className="font-editorial text-base text-[#16A34A] tabular-nums">
                    {liveDrops}
                  </strong>{' '}
                  Live
                </span>
                <span className="text-[#CBD5E1]">·</span>
                <span>
                  <strong className="font-editorial text-base text-[#0A84FF] tabular-nums">
                    {upcomingDrops}
                  </strong>{' '}
                  Upcoming
                </span>
              </div>
              <p className="text-[11px] text-[#64748B] mt-0.5">
                Managed in Collections &amp; Drops
              </p>
            </div>
          </div>
        </div>
      )}
    </SectionCard>
  );
}
