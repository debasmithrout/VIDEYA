import { ArrowUpDown, Calendar, Eye, RotateCcw } from 'lucide-react';
import { EmptyState, SectionCard, StatusBadge } from '@/components/common/AdminPrimitives';
import {
  FilterChipBar,
  ModuleLoadingSkeleton,
  ModuleUnavailableState,
  PaginationBar,
  SearchField,
} from '@/components/common/CommercePrimitives';
import {
  type CustomerFilterCriteria,
  type CustomerPurchaseCadenceFilter,
  type CustomerSortOption,
  getCustomerInitials,
  maskCustomerEmail,
  maskCustomerPhone,
} from '@/components/customers/customerDisplayHelpers';
import { MembershipBadge } from '@/components/loyalty/MembershipBadge';
import { ALL_LOYALTY_TIER_OPTIONS } from '@/components/loyalty/loyaltyHelpers';
import type { AdminCustomer, LoyaltyTier } from '@/types/admin';
import { formatInr } from '@/utils/format';

export function CustomerDirectoryTable({
  customers,
  totalLoadedCount,
  serverTotalCount,
  criteria,
  onCriteriaChange,
  onResetFilters,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  loading,
  errorMessage,
  onRetry,
  canViewSpend,
  scopeBannerNote,
  onSelectCustomer,
}: {
  customers: AdminCustomer[];
  totalLoadedCount: number;
  serverTotalCount?: number | null;
  criteria: CustomerFilterCriteria;
  onCriteriaChange: (patch: Partial<CustomerFilterCriteria>) => void;
  onResetFilters: () => void;
  page: number;
  pageSize: number;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange: (nextSize: number) => void;
  loading: boolean;
  errorMessage?: string | null;
  onRetry?: () => void;
  canViewSpend: boolean;
  scopeBannerNote: string;
  onSelectCustomer: (customer: AdminCustomer) => void;
}) {
  const hasActiveFilters =
    Boolean(criteria.query.trim()) ||
    criteria.accountStatus !== 'all' ||
    criteria.loyaltyTier !== 'all' ||
    criteria.purchaseCadence !== 'all' ||
    Boolean(criteria.dateFrom) ||
    Boolean(criteria.dateTo);

  const isServerPaged = typeof serverTotalCount === 'number' && serverTotalCount >= 0;
  const totalPages = isServerPaged
    ? Math.max(1, Math.ceil(serverTotalCount / pageSize))
    : Math.max(1, Math.ceil(customers.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = isServerPaged
    ? customers
    : customers.slice((safePage - 1) * pageSize, safePage * pageSize);

  const statusTone = (st: AdminCustomer['accountStatus']) =>
    st === 'vip' ? 'warning' : st === 'restricted' ? 'error' : 'success';

  return (
    <SectionCard
      eyebrow="MASKED PII DIRECTORY"
      title="Customer Directory"
      action={
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-mono text-[11px] text-[#64748B]">
            {customers.length} of {totalLoadedCount} ({scopeBannerNote})
          </span>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[8px] border border-[#E2E8F0] hover:border-[#0A84FF] text-[#111827] font-medium cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Clear Filters
            </button>
          )}
        </div>
      }
    >
      <div className="space-y-4">
        {/* Directory Controls */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
          <SearchField
            value={criteria.query}
            onChange={(next) => onCriteriaChange({ query: next })}
            placeholder="Search customer name, ID, email, phone, or city..."
            ariaLabel="Search customers in loaded scope"
            className="lg:col-span-4"
          />

          <div className="lg:col-span-8 flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by customer lifecycle status"
              value={criteria.accountStatus}
              onChange={(e) =>
                onCriteriaChange({
                  accountStatus: e.target.value as CustomerFilterCriteria['accountStatus'],
                })
              }
              className="px-3 py-2 text-xs bg-white border border-[#E2E8F0] rounded-[8px] text-[#111827] focus:outline-none focus:border-[#0A84FF]"
            >
              <option value="all">All Account Statuses</option>
              <option value="active">Active</option>
              <option value="vip">VIP Account Status</option>
              <option value="restricted">Restricted</option>
            </select>

            <select
              aria-label="Filter by loyalty membership tier"
              value={criteria.loyaltyTier}
              onChange={(e) =>
                onCriteriaChange({
                  loyaltyTier: e.target.value as 'all' | LoyaltyTier | 'unassigned',
                })
              }
              className="px-3 py-2 text-xs bg-white border border-[#E2E8F0] rounded-[8px] text-[#111827] focus:outline-none focus:border-[#0A84FF]"
            >
              <option value="all">All Membership Tiers</option>
              {ALL_LOYALTY_TIER_OPTIONS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
              <option value="unassigned">Tier Unavailable</option>
            </select>

            <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#64748B] max-w-full">
              <Calendar className="w-3.5 h-3.5 shrink-0" />
              <input
                type="date"
                aria-label="Registration start date"
                value={criteria.dateFrom}
                onChange={(e) => onCriteriaChange({ dateFrom: e.target.value })}
                className="min-w-0 max-w-full px-2 py-1.5 border border-[#E2E8F0] rounded-[8px] text-xs font-mono text-[#111827]"
              />
              <span aria-hidden="true">–</span>
              <input
                type="date"
                aria-label="Registration end date"
                value={criteria.dateTo}
                onChange={(e) => onCriteriaChange({ dateTo: e.target.value })}
                className="min-w-0 max-w-full px-2 py-1.5 border border-[#E2E8F0] rounded-[8px] text-xs font-mono text-[#111827]"
              />
            </div>

            <label className="inline-flex items-center gap-1.5 text-xs text-[#64748B] sm:ml-auto max-w-full">
              <ArrowUpDown className="w-3.5 h-3.5 shrink-0" />
              <select
                aria-label="Sort customers"
                value={criteria.sort}
                onChange={(e) => onCriteriaChange({ sort: e.target.value as CustomerSortOption })}
                className="min-w-0 max-w-full px-3 py-2 text-xs bg-white border border-[#E2E8F0] rounded-[8px] text-[#111827] focus:outline-none focus:border-[#0A84FF]"
              >
                <option value="highest_spend">Sort: Highest Spend</option>
                <option value="most_orders">Sort: Most Orders</option>
                <option value="latest_order">Sort: Latest Order</option>
                <option value="newest_joined">Sort: Newest Joined</option>
                <option value="name_asc">Sort: Name A–Z</option>
              </select>
            </label>
          </div>
        </div>

        <FilterChipBar<CustomerPurchaseCadenceFilter>
          ariaLabel="Filter by purchase history"
          value={criteria.purchaseCadence}
          onChange={(next) => onCriteriaChange({ purchaseCadence: next })}
          options={[
            { id: 'all', label: 'All Purchase Histories', tone: 'default' },
            { id: 'repeat', label: 'Returning (2+ Orders)', tone: 'accent' },
            { id: 'one_time', label: 'First-Time (1 Order)', tone: 'success' },
            { id: 'zero', label: 'Zero Orders (0)' },
          ]}
        />

        {errorMessage ? (
          <ModuleUnavailableState
            title="Live Customer Directory Unavailable"
            message={errorMessage}
            onRetry={onRetry}
            retrying={loading}
          />
        ) : loading ? (
          <ModuleLoadingSkeleton rows={5} />
        ) : paged.length === 0 ? (
          <EmptyState
            title="No Customer Profiles Matched"
            message={
              hasActiveFilters
                ? 'Adjust search terms, date bounds, or membership filters within the loaded dataset.'
                : 'No customer records were returned by the active data source.'
            }
            action={
              hasActiveFilters ? (
                <button
                  type="button"
                  onClick={onResetFilters}
                  className="px-3.5 py-2 rounded-[8px] bg-[#101820] text-white text-xs font-semibold cursor-pointer"
                >
                  Reset Active Filters
                </button>
              ) : undefined
            }
          />
        ) : (
          <>
            {/* Desktop Directory Table (Masked PII by Default) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#64748B] font-mono text-[10px] uppercase tracking-[0.1em] border-y border-[#E2E8F0]">
                  <tr>
                    <th className="py-3 px-3">Customer</th>
                    <th className="py-3 px-3">Masked Contact</th>
                    <th className="py-3 px-3">Membership</th>
                    <th className="py-3 px-3">Orders</th>
                    <th className="py-3 px-3 text-right">Customer Spend</th>
                    <th className="py-3 px-3">Last Purchase</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3 text-right">Profile</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {paged.map((c) => (
                    <tr key={c.id} className="hover:bg-[#F8FAFC] transition-colors">
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2.5">
                          <span
                            aria-hidden="true"
                            className="w-8 h-8 rounded-full bg-[#101820] text-white font-mono text-[11px] font-bold flex items-center justify-center shrink-0"
                          >
                            {getCustomerInitials(c.fullName)}
                          </span>
                          <div className="min-w-0">
                            <p className="font-semibold text-[#111827] truncate">{c.fullName}</p>
                            <p className="font-mono text-[10px] text-[#64748B]">
                              {c.id} · {c.city || 'City unknown'}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-[#475569]">
                        <p className="font-mono text-[11px]">{maskCustomerEmail(c.email)}</p>
                        <p className="font-mono text-[10px] text-[#64748B]">
                          {maskCustomerPhone(c.phone)}
                        </p>
                      </td>
                      <td className="py-3 px-3">
                        <MembershipBadge tier={c.loyaltyTier} />
                      </td>
                      <td className="py-3 px-3 font-mono font-semibold text-[#111827] tabular-nums">
                        <span>{c.totalOrders}</span>
                        {typeof c.eligibleCompletedOrders === 'number' && (
                          <span className="block text-[10px] font-normal text-[#64748B]">
                            {c.eligibleCompletedOrders} eligible
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-[#111827] tabular-nums">
                        {!canViewSpend ? (
                          <span className="text-[11px] font-normal text-[#64748B]">Restricted</span>
                        ) : typeof c.totalSpentInr === 'number' ? (
                          formatInr(c.totalSpentInr)
                        ) : (
                          <span className="text-[11px] font-normal text-[#D97706]">Unavailable</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-[#475569] whitespace-nowrap">
                        {c.lastOrderAtIst ? c.lastOrderAtIst : 'No purchases'}
                      </td>
                      <td className="py-3 px-3">
                        <StatusBadge label={c.accountStatus} tone={statusTone(c.accountStatus)} />
                      </td>
                      <td className="py-3 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => onSelectCustomer(c)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] border border-[#E2E8F0] hover:border-[#0A84FF] hover:text-[#0A84FF] font-semibold text-[11px] text-[#111827] cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          View 360
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Customer Cards */}
            <div className="md:hidden space-y-3">
              {paged.map((c) => (
                <article
                  key={c.id}
                  className="p-4 rounded-[10px] border border-[#E2E8F0] bg-white space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        aria-hidden="true"
                        className="w-9 h-9 rounded-full bg-[#101820] text-white font-mono text-xs font-bold flex items-center justify-center shrink-0"
                      >
                        {getCustomerInitials(c.fullName)}
                      </span>
                      <div className="min-w-0">
                        <h3 className="font-semibold text-sm text-[#111827] truncate">
                          {c.fullName}
                        </h3>
                        <p className="font-mono text-[10px] text-[#64748B]">
                          {c.id} · {c.city || 'City unknown'}
                        </p>
                      </div>
                    </div>
                    <StatusBadge label={c.accountStatus} tone={statusTone(c.accountStatus)} />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <MembershipBadge tier={c.loyaltyTier} />
                    <span className="font-mono text-[11px] text-[#475569]">
                      {maskCustomerEmail(c.email)}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#E2E8F0] text-xs">
                    <div>
                      <span className="text-[10px] font-mono uppercase text-[#64748B] block">
                        Orders
                      </span>
                      <strong className="font-mono text-[#111827] tabular-nums">
                        {c.totalOrders}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] font-mono uppercase text-[#64748B] block">
                        Customer Spend
                      </span>
                      <strong className="font-mono text-[#111827] tabular-nums">
                        {!canViewSpend
                          ? 'Restricted'
                          : typeof c.totalSpentInr === 'number'
                            ? formatInr(c.totalSpentInr)
                            : 'Unavailable'}
                      </strong>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectCustomer(c)}
                    className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-[8px] bg-[#101820] hover:bg-[#1E293B] text-white text-xs font-semibold cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Open Customer 360
                  </button>
                </article>
              ))}
            </div>

            <PaginationBar
              totalItems={isServerPaged ? serverTotalCount : customers.length}
              page={safePage}
              pageSize={pageSize}
              onPageChange={onPageChange}
              onPageSizeChange={onPageSizeChange}
              scopeNote={scopeBannerNote}
            />
          </>
        )}
      </div>
    </SectionCard>
  );
}
