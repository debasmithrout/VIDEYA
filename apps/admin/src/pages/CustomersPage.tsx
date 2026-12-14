import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search, ShieldCheck, X } from 'lucide-react';
import {
  EmptyState,
  PageHeader,
  PermissionRequired,
  StatusBadge,
} from '@/components/common/AdminPrimitives';
import { V1_ADMIN_SCOPE } from '@/config/v1Scope';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { useAdminStore } from '@/context/AdminStoreContext';
import { getCustomerReviewAggregatesSync } from '@/services/reviewsService';
import type { AdminCustomer } from '@/types/admin';
import { formatInr } from '@/utils/format';

export function CustomersDeferredView() {
  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="VIDEYA V1.1 DEFERRED MODULE"
        title="Customers & Spend History"
        description="Customer CRM directory and lifetime spend aggregation (/api/v1/admin/customers) are scheduled for VIDEYA v1.1. Order-level client summaries remain visible inside Orders and Returns."
      />
      <EmptyState
        title="Customer Directory Deferred to v1.1"
        message="Active v1.0 Admin operations are locked to Dashboard, Products, Inventory, Collections & Drops, Pre-Orders, Orders, Shipping, Returns, Reviews, Selling & GST, Analytics, Staff, and Activity Logs."
      />
    </div>
  );
}

export function CustomersPage() {
  if (!V1_ADMIN_SCOPE.enableCustomersCrm) {
    return (
      <PermissionRequired permission="customers:read">
        <CustomersDeferredView />
      </PermissionRequired>
    );
  }

  return (
    <PermissionRequired permission="customers:read">
      <CustomersContent />
    </PermissionRequired>
  );
}

function CustomersContent() {
  const { hasPermission } = useAdminAuth();
  const { usingDevFixtures, customers, globalSearch } = useAdminStore();
  const canViewReviews = hasPermission('reviews:read');
  const reviewAggs = useMemo(() => getCustomerReviewAggregatesSync(), []);
  const [searchParams] = useSearchParams();
  const [query, setQuery] = useState(searchParams.get('q') ?? '');
  const [selected, setSelected] = useState<AdminCustomer | null>(null);

  useEffect(() => {
    if (!selected) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelected(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selected]);

  const filtered = useMemo(() => {
    const q = (query || globalSearch).trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q)
    );
  }, [customers, globalSearch, query]);

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="CLIENT DIRECTORY"
        title="Customers & Spend History"
        description="View verified customer profiles and order history. Passwords, OTP codes, session tokens, and payment credentials are never exposed to frontend admin clients."
      />

      <div className="p-3 bg-white border border-[var(--border-subtle)] rounded-arch flex items-center gap-2.5 text-xs">
        <ShieldCheck className="w-4 h-4 text-[#DB0D75] shrink-0" />
        <span>
          PII Protection Active: Fields are strictly scoped to backend-permitted profile, city, contact, and aggregated INR spend metrics.
        </span>
      </div>

      {!usingDevFixtures && (
        <div
          role="status"
          className="p-3.5 bg-[#D8E2EB]/45 border-l-4 border-[#134371] text-xs text-[#134371]"
        >
          <strong>Backend Endpoint Pending:</strong> The Admin Customer Directory endpoint (<code>GET /api/v1/admin/customers</code>) is not implemented in backend release <code>e8e67f65</code>. Customer PII is never fabricated in live mode.
        </div>
      )}

      <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-4 flex items-center gap-2">
        <Search className="w-3.5 h-3.5 text-[#134371]" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search customer name, email, or city..."
          className="w-full text-xs bg-transparent focus:outline-none"
        />
      </div>

      <div className="bg-white border border-[var(--border-subtle)] rounded-arch overflow-hidden card-elevation">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#134371] text-white font-mono text-[10px] uppercase tracking-[0.12em]">
              <tr>
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-3">Contact</th>
                <th className="py-3 px-3">City</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3">Orders</th>
                <th className="py-3 px-3 text-right">Total Spend</th>
                <th className="py-3 px-4 text-right">Profile</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-4">
                    <EmptyState
                      title="No Matching Customer Profiles"
                      message="Adjust your search query or connect /api/v1/admin/customers."
                    />
                  </td>
                </tr>
              ) : (
                filtered.map((c) => (
                <tr key={c.id} className="hover:bg-[#D8E2EB]/25">
                  <td className="py-3 px-4 font-semibold text-[#134371]">{c.fullName}</td>
                  <td className="py-3 px-3">
                    <p>{c.email}</p>
                    <p className="font-mono text-[10px] text-[var(--ink-muted)]">{c.phone}</p>
                  </td>
                  <td className="py-3 px-3">{c.city}</td>
                  <td className="py-3 px-3">
                    <StatusBadge
                      label={c.accountStatus}
                      tone={c.accountStatus === 'vip' ? 'fuchsia' : 'ice'}
                    />
                  </td>
                  <td className="py-3 px-3 font-mono font-semibold">{c.totalOrders}</td>
                  <td className="py-3 px-3 text-right font-mono font-bold">
                    {formatInr(c.totalSpentInr)}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => setSelected(c)}
                      className="px-2.5 py-1 border border-[var(--border-strong)] hover:bg-[#134371] hover:text-white font-mono text-[10px] uppercase rounded-sharp cursor-pointer"
                    >
                      View Profile
                    </button>
                  </td>
                </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selected && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Customer profile for ${selected.fullName}`}
          onClick={() => setSelected(null)}
          className="fixed inset-0 z-50 bg-[#134371]/60 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-[#134371] rounded-arch max-w-lg w-full p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between">
              <div>
                <span className="eyebrow-label text-[#DB0D75] font-semibold">CUSTOMER PROFILE</span>
                <h2 className="text-xl font-bold text-[#134371] uppercase mt-0.5">
                  {selected.fullName}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Close customer profile"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs p-3.5 bg-[#D8E2EB]/35 rounded-sharp">
              <div>
                <span className="eyebrow-label text-[var(--ink-muted)] block">EMAIL</span>
                <strong>{selected.email}</strong>
              </div>
              <div>
                <span className="eyebrow-label text-[var(--ink-muted)] block">PHONE</span>
                <strong className="font-mono">{selected.phone}</strong>
              </div>
              <div>
                <span className="eyebrow-label text-[var(--ink-muted)] block">JOINED</span>
                <span>{selected.joinedAtIst}</span>
              </div>
              <div>
                <span className="eyebrow-label text-[var(--ink-muted)] block">TOTAL SPENT</span>
                <strong className="font-mono">{formatInr(selected.totalSpentInr)}</strong>
              </div>
            </div>
            <div>
              <h3 className="font-mono text-xs font-bold uppercase text-[#134371] mb-2">
                Associated Orders
              </h3>
              <div className="flex flex-wrap gap-2">
                {selected.orderNumbers.map((num) => (
                  <Link
                    key={num}
                    to={`/orders?q=${encodeURIComponent(num)}`}
                    onClick={() => setSelected(null)}
                    className="hover:opacity-85 transition-opacity"
                  >
                    <StatusBadge label={`#${num}`} tone="navy" />
                  </Link>
                ))}
              </div>
            </div>

            {canViewReviews && (
              <div className="p-3.5 rounded-sharp bg-[#F8FAFC] border border-[var(--border-subtle)] space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-bold uppercase text-[#134371]">
                    Customer Review Summary
                  </span>
                  <Link
                    to={`/reviews?customerId=${encodeURIComponent(selected.id)}`}
                    className="font-mono text-[10px] font-bold uppercase text-[#DB0D75] hover:underline"
                  >
                    View Customer Reviews →
                  </Link>
                </div>
                {reviewAggs[selected.id] ? (
                  <div className="grid grid-cols-4 gap-2 font-mono text-[11px]">
                    <div>
                      Total: <strong>{reviewAggs[selected.id].totalReviews}</strong>
                    </div>
                    <div>
                      Published: <strong>{reviewAggs[selected.id].publishedReviews}</strong>
                    </div>
                    <div>
                      Pending: <strong>{reviewAggs[selected.id].pendingReviews}</strong>
                    </div>
                    <div className="text-[#DB0D75]">
                      Reported: <strong>{reviewAggs[selected.id].reportedReviews}</strong>
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-[var(--ink-muted)]">
                    No submitted product reviews found for this client.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
