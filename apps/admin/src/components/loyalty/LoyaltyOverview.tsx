import { useMemo, useState } from 'react';
import { Award, Clock, Eye, Info, ShieldAlert } from 'lucide-react';
import { EmptyState, SectionCard, StatusBadge } from '@/components/common/AdminPrimitives';
import { FilterChipBar, PaginationBar, SearchField } from '@/components/common/CommercePrimitives';
import {
  getCustomerInitials,
  maskCustomerEmail,
} from '@/components/customers/customerDisplayHelpers';
import { LoyaltyDistributionChart } from '@/components/loyalty/LoyaltyDistributionChart';
import { MembershipBadge } from '@/components/loyalty/MembershipBadge';
import { MembershipProgress } from '@/components/loyalty/MembershipProgress';
import {
  PLANNED_LOYALTY_TIERS,
  getLoyaltyStatusBadgeMeta,
} from '@/components/loyalty/loyaltyHelpers';
import type { AdminCustomer, LoyaltyMembershipStatus, LoyaltyTier } from '@/types/admin';

export function LoyaltyOverview({
  customers,
  usingDevFixtures,
  onSelectCustomer,
}: {
  customers: AdminCustomer[];
  usingDevFixtures: boolean;
  onSelectCustomer: (customer: AdminCustomer) => void;
}) {
  const [tierFilter, setTierFilter] = useState<'all' | LoyaltyTier | 'unassigned'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | LoyaltyMembershipStatus>('all');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const tierCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const c of customers) {
      const k = c.loyaltyTier ?? 'Unassigned';
      map[k] = (map[k] ?? 0) + 1;
    }
    return map;
  }, [customers]);

  const filteredMembers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return customers.filter((c) => {
      if (tierFilter !== 'all') {
        if (tierFilter === 'unassigned') {
          if (c.loyaltyTier != null) return false;
        } else if (c.loyaltyTier !== tierFilter) {
          return false;
        }
      }
      if (statusFilter !== 'all' && c.loyaltyStatus !== statusFilter) {
        return false;
      }
      if (q) {
        const hit =
          c.fullName.toLowerCase().includes(q) ||
          c.id.toLowerCase().includes(q) ||
          c.city.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [customers, query, statusFilter, tierFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredMembers.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedMembers = filteredMembers.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <div className="space-y-6">
      {/* Authoritative Rule & Backend Alignment Notice */}
      <div className="admin-card p-4 border-[#0A84FF]/30 bg-[#0A84FF]/5 flex flex-col sm:flex-row sm:items-start gap-3 text-xs text-[#111827]">
        <Info className="w-4 h-4 text-[#0A84FF] shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-semibold">
            Backend-Authoritative Membership Visualization ({usingDevFixtures ? 'QA Preview Fixtures' : 'Live Mode'})
          </p>
          <p className="text-[#475569] leading-relaxed">
            Planned tier thresholds: <strong>Regular</strong> (1–4 eligible orders),{' '}
            <strong>Loyal</strong> (5–9), <strong>Elite</strong> (10–19), and <strong>VIP</strong>{' '}
            (20+). Eligibility applies strictly to delivered, non-refunded orders; cancelled orders
            never count. Note: Customer storefront interim logic currently maps 2/5/10 completed
            orders until backend loyalty persistence is deployed.
          </p>
        </div>
      </div>

      {/* Membership Tier Cards (Planned Structure + Real Loaded Member Counts) */}
      <section aria-label="VIP and Loyalty Tier Overview" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {PLANNED_LOYALTY_TIERS.map((def) => {
          const memberCount = tierCounts[def.tier] ?? 0;
          return (
            <div
              key={def.tier}
              className="admin-card p-5 flex flex-col justify-between gap-3.5"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <MembershipBadge tier={def.tier} size="md" />
                  <span className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#64748B]">
                    Planned Tier
                  </span>
                </div>
                <p className="text-xs font-semibold text-[#111827]">{def.rangeLabel}</p>
                <p className="text-xs text-[#64748B] leading-relaxed">{def.summary}</p>
              </div>

              <div className="pt-3 border-t border-[#E2E8F0] space-y-2">
                <div className="flex items-baseline justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#64748B]">
                    Loaded Members
                  </span>
                  <strong className="font-editorial text-2xl font-bold text-[#111827] tabular-nums">
                    {memberCount}
                  </strong>
                </div>
                <ul className="space-y-1 text-[11px] text-[#475569]">
                  {def.plannedBenefits.map((b) => (
                    <li key={b} className="flex items-start gap-1.5">
                      <span aria-hidden="true" className="text-[#0A84FF]">•</span>
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          );
        })}
      </section>

      {/* Distribution Chart + Benefits / Expiration Governance Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-6">
          <LoyaltyDistributionChart
            customers={customers}
            selectedTier={tierFilter}
            onSelectTier={(next) => {
              setTierFilter(next);
              setPage(1);
            }}
          />
        </div>

        <div className="lg:col-span-6 flex flex-col gap-5">
          <SectionCard
            eyebrow="GOVERNANCE & BENEFITS"
            title="Planned Benefits Catalog (Read-Only)"
            action={<StatusBadge label="REQUIRES BACKEND" tone="warning" />}
          >
            <div className="space-y-2.5 text-xs text-[#475569]">
              <p className="leading-relaxed">
                Automated member discounts, drop early-access entitlements, birthday offers, and
                VIP priority support controls require backend loyalty benefit configuration and
                authorization rules. No browser-only benefit toggles or discount rules are active.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                {[
                  { name: 'Member Discounts', status: 'Planned · Checkout Coupon API Needed' },
                  { name: 'Early Drop Access', status: 'Planned · Drop Allowlist API Needed' },
                  { name: 'Priority Support SLA', status: 'Planned · Support Module Needed' },
                  { name: 'Birthday Archive Offer', status: 'Planned · Profile DOB Policy Needed' },
                ].map((item) => (
                  <div
                    key={item.name}
                    className="p-2.5 rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC]"
                  >
                    <p className="font-semibold text-[#111827]">{item.name}</p>
                    <p className="text-[11px] text-[#64748B] mt-0.5">{item.status}</p>
                  </div>
                ))}
              </div>
            </div>
          </SectionCard>

          <SectionCard
            eyebrow="EXPIRATION POLICY"
            title="Inactivity & Expiration Rules"
            action={<Clock className="w-4 h-4 text-[#64748B]" />}
          >
            <div className="flex items-start gap-2.5 text-xs text-[#475569]">
              <ShieldAlert className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                The 60-day inactivity expiration concept is unapproved/unverified on the backend.
                This console never auto-expires or downgrades memberships via client timers.
                Expiration dates shown below reflect backend-supplied values only.
              </p>
            </div>
          </SectionCard>
        </div>
      </div>

      {/* VIP & Membership Directory */}
      <SectionCard
        eyebrow="MEMBERSHIP DIRECTORY"
        title="Customer Tier & Eligibility Directory"
        action={
          <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#64748B]">
            <Award className="w-3.5 h-3.5 text-[#D97706]" />
            Loaded records scope ({filteredMembers.length} matching)
          </span>
        }
      >
        <div className="space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <FilterChipBar
              ariaLabel="Filter membership directory by tier"
              value={tierFilter}
              onChange={(next) => {
                setTierFilter(next);
                setPage(1);
              }}
              options={[
                { id: 'all', label: 'All Tiers', count: customers.length, tone: 'default' },
                { id: 'VIP', label: 'VIP', count: tierCounts['VIP'] ?? 0, tone: 'warning' },
                { id: 'Elite', label: 'Elite', count: tierCounts['Elite'] ?? 0, tone: 'accent' },
                { id: 'Loyal', label: 'Loyal', count: tierCounts['Loyal'] ?? 0, tone: 'accent' },
                { id: 'Regular', label: 'Regular', count: tierCounts['Regular'] ?? 0 },
                { id: 'Not Enrolled', label: 'Not Enrolled', count: tierCounts['Not Enrolled'] ?? 0 },
              ]}
            />

            <div className="flex flex-wrap items-center gap-2">
              <SearchField
                value={query}
                onChange={(v) => {
                  setQuery(v);
                  setPage(1);
                }}
                placeholder="Search member name, ID, city..."
                ariaLabel="Search VIP membership directory"
                className="w-full sm:w-60"
              />
              <select
                aria-label="Filter by membership status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as 'all' | LoyaltyMembershipStatus);
                  setPage(1);
                }}
                className="px-3 py-2 text-xs bg-white border border-[#E2E8F0] rounded-[8px] text-[#111827] focus:outline-none focus:border-[#0A84FF]"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active Membership</option>
                <option value="expired">Expired Membership</option>
                <option value="not_enrolled">Not Enrolled</option>
                <option value="pending_review">Pending Review</option>
              </select>
            </div>
          </div>

          {pagedMembers.length === 0 ? (
            <EmptyState
              title="No Matching Loyalty Members"
              message="No loaded customers match the selected membership tier or status filter."
            />
          ) : (
            <>
              {/* Desktop Membership Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8FAFC] text-[#64748B] font-mono text-[10px] uppercase tracking-[0.08em] border-y border-[#E2E8F0]">
                    <tr>
                      <th className="py-3 px-2.5">Member</th>
                      <th className="py-3 px-2.5">Tier</th>
                      <th className="py-3 px-2.5">Eligible</th>
                      <th className="py-3 px-2.5">Progress</th>
                      <th className="py-3 px-2.5">Eligible Purchase / Expiry</th>
                      <th className="py-3 px-2.5">Status</th>
                      <th className="py-3 px-2.5 text-right">Profile</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {pagedMembers.map((member) => {
                      const statusMeta = getLoyaltyStatusBadgeMeta(member.loyaltyStatus);
                      return (
                        <tr key={member.id} className="hover:bg-[#F8FAFC]">
                          <td className="py-3 px-2.5">
                            <div className="flex items-center gap-2">
                              <span className="w-8 h-8 rounded-full bg-[#101820] text-white font-mono text-[11px] font-bold flex items-center justify-center shrink-0">
                                {getCustomerInitials(member.fullName)}
                              </span>
                              <div className="min-w-0">
                                <p className="font-semibold text-[#111827] truncate">{member.fullName}</p>
                                <p className="font-mono text-[10px] text-[#64748B]">
                                  {member.id} · {maskCustomerEmail(member.email)}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-2.5">
                            <MembershipBadge tier={member.loyaltyTier} />
                          </td>
                          <td className="py-3 px-2.5 font-mono font-semibold text-[#111827] tabular-nums whitespace-nowrap">
                            {member.eligibleCompletedOrders ?? 'Unavailable'}
                          </td>
                          <td className="py-3 px-2.5 min-w-[180px] max-w-[260px]">
                            <MembershipProgress customer={member} compact />
                          </td>
                          <td className="py-3 px-2.5 text-[#475569] whitespace-nowrap">
                            <p className="text-[11px] font-medium text-[#111827]">
                              {member.lastEligiblePurchaseAtIst || 'Unavailable'}
                            </p>
                            <p className="text-[10px] text-[#64748B]">
                              Exp: {member.loyaltyExpiresAtIst || 'Not set'}
                            </p>
                          </td>
                          <td className="py-3 px-2.5">
                            <StatusBadge label={statusMeta.label} tone={statusMeta.tone} />
                          </td>
                          <td className="py-3 px-2.5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onSelectCustomer(member)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[8px] border border-[#E2E8F0] hover:border-[#0A84FF] hover:text-[#0A84FF] font-semibold text-[11px] text-[#111827] cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              View 360
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Stacked Membership Cards */}
              <div className="md:hidden space-y-3">
                {pagedMembers.map((member) => {
                  const statusMeta = getLoyaltyStatusBadgeMeta(member.loyaltyStatus);
                  return (
                    <div
                      key={member.id}
                      className="p-4 rounded-[10px] border border-[#E2E8F0] bg-white space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-9 h-9 rounded-full bg-[#101820] text-white font-mono text-xs font-bold flex items-center justify-center shrink-0">
                            {getCustomerInitials(member.fullName)}
                          </span>
                          <div className="min-w-0">
                            <p className="font-semibold text-sm text-[#111827] truncate">
                              {member.fullName}
                            </p>
                            <p className="font-mono text-[10px] text-[#64748B]">{member.id}</p>
                          </div>
                        </div>
                        <StatusBadge label={statusMeta.label} tone={statusMeta.tone} />
                      </div>

                      <MembershipProgress customer={member} compact />

                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#64748B] pt-1">
                        <span>
                          Expires: {member.loyaltyExpiresAtIst || 'Not set'}
                        </span>
                        <button
                          type="button"
                          onClick={() => onSelectCustomer(member)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[8px] bg-[#101820] text-white font-semibold text-xs cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          View Profile
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <PaginationBar
                totalItems={filteredMembers.length}
                page={safePage}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={(nextSize) => {
                  setPageSize(nextSize);
                  setPage(1);
                }}
                scopeNote="Loaded records only"
              />
            </>
          )}
        </div>
      </SectionCard>
    </div>
  );
}

