import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { adminApiClient } from '@/services/adminApiClient';
import {
  Activity,
  Award,
  CreditCard,
  Mail,
  MapPin,
  MessageSquareQuote,
  Package,
  Phone,
  RefreshCcw,
  ShieldCheck,
  ShoppingBag,
  X,
} from 'lucide-react';
import { StatusBadge } from '@/components/common/AdminPrimitives';
import { ModalPortal } from '@/components/common/CommercePrimitives';
import {
  getCustomerInitials,
  getOrdersForCustomer,
  getVerificationBadgeInfo,
} from '@/components/customers/customerDisplayHelpers';
import { MembershipBadge } from '@/components/loyalty/MembershipBadge';
import { MembershipProgress } from '@/components/loyalty/MembershipProgress';
import { getLoyaltyStatusBadgeMeta } from '@/components/loyalty/loyaltyHelpers';
import {
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
  SHIPPING_STATUS_META,
  parseIstOrIsoTimestamp,
} from '@/components/orders/orderDisplayHelpers';
import { getCustomerReviewAggregatesSync } from '@/services/reviewsService';
import type { AdminCustomer, AdminOrder, ReturnExchangeRequest } from '@/types/admin';
import { formatInr } from '@/utils/format';

export function CustomerDetailDrawer({
  customer,
  orders,
  returns,
  canViewSpend,
  canViewReviews,
  canViewReturns,
  onClose,
}: {
  customer: AdminCustomer | null;
  orders: AdminOrder[];
  returns: ReturnExchangeRequest[];
  canViewSpend: boolean;
  canViewReviews: boolean;
  canViewReturns: boolean;
  onClose: () => void;
}) {
  const titleId = useId();
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const [supportTickets, setSupportTickets] = useState<
    Array<{ id: string; ticket_reference: string; status: string; created_at: string }>
  >([]);
  const [ticketsLoading, setTicketsLoading] = useState(false);

  useEffect(() => {
    if (!customer) {
      setSupportTickets([]);
      return;
    }
    let active = true;
    setTicketsLoading(true);
    adminApiClient
      .get<{
        supportTickets?: Array<{
          id: string;
          ticket_reference: string;
          status: string;
          created_at: string;
        }>;
      }>(`/admin/customers/${encodeURIComponent(customer.id)}`)
      .then((res) => {
        if (active) {
          setSupportTickets(Array.isArray(res.data?.supportTickets) ? res.data.supportTickets : []);
        }
      })
      .catch(() => {
        if (active) setSupportTickets([]);
      })
      .finally(() => {
        if (active) setTicketsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [customer]);

  useEffect(() => {
    if (!customer) return;
    const prevFocus =
      typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
    closeBtnRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      prevFocus?.focus?.();
    };
  }, [customer, onClose]);

  if (!customer) return null;

  const matchedOrders = getOrdersForCustomer(customer, orders);
  const matchedOrderNumbers = new Set([
    ...customer.orderNumbers,
    ...matchedOrders.map((o) => o.orderNumber),
  ]);
  const matchedReturns = returns.filter((r) => matchedOrderNumbers.has(r.orderNumber));

  const reviewAggs = canViewReviews ? getCustomerReviewAggregatesSync() : {};
  const reviewSummary = reviewAggs[customer.id];

  const emailVerify = getVerificationBadgeInfo(customer.emailVerified);
  const phoneVerify = getVerificationBadgeInfo(customer.phoneVerified);
  const loyaltyStatusMeta = getLoyaltyStatusBadgeMeta(customer.loyaltyStatus);

  const deliveredLoadedCount =
    customer.deliveredOrdersCount ??
    matchedOrders.filter((o) => o.orderStatus === 'delivered').length;
  const returnedLoadedCount =
    customer.returnedOrdersCount ??
    (matchedOrders.filter((o) => o.orderStatus === 'returned' || o.orderStatus === 'refunded')
      .length ||
      matchedReturns.length);
  const cancelledLoadedCount =
    customer.cancelledOrdersCount ??
    matchedOrders.filter((o) => o.orderStatus === 'cancelled').length;

  const aovInr =
    canViewSpend &&
    typeof customer.totalSpentInr === 'number' &&
    customer.totalOrders > 0
      ? Math.round(customer.totalSpentInr / customer.totalOrders)
      : null;

  // Chronological Activity Events strictly from actual loaded records
  const activityEvents: Array<{ id: string; timestampIst: string; label: string; detail: string }> =
    [
      ...(customer.joinedAtIst
        ? [
            {
              id: 'ev-reg',
              timestampIst: customer.joinedAtIst,
              label: 'Account Registered',
              detail: `Profile ${customer.id} (${customer.city || 'City unspecified'})`,
            },
          ]
        : []),
      ...matchedOrders.map((o) => ({
        id: `ev-ord-${o.id}`,
        timestampIst: o.orderDateIst,
        label: `Order #${o.orderNumber} (${ORDER_STATUS_META[o.orderStatus]?.label ?? o.orderStatus})`,
        detail: `${o.items.length} item(s) · ${canViewSpend ? formatInr(o.totalAmountInr) : 'Spend hidden by role'}`,
      })),
      ...matchedReturns.map((r) => ({
        id: `ev-ret-${r.id}`,
        timestampIst: r.requestedAtIst,
        label: `Return / Exchange (${r.requestType.toUpperCase()})`,
        detail: `Order #${r.orderNumber} · ${r.productName}`,
      })),
    ].sort((a, b) => parseIstOrIsoTimestamp(b.timestampIst) - parseIstOrIsoTimestamp(a.timestampIst));

  return (
    <ModalPortal>
      <div
        onClick={onClose}
        className="fixed inset-0 z-50 bg-[#101820]/55 backdrop-blur-[2px] flex justify-end"
      >
        <aside
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-2xl h-full bg-white border-l border-[#E2E8F0] shadow-2xl flex flex-col overflow-hidden"
        >
          {/* A. Customer Identity Header */}
          <header className="px-5 py-4 border-b border-[#E2E8F0] bg-[#F8FAFC] flex items-start justify-between gap-4 shrink-0">
            <div className="flex items-start gap-3 min-w-0">
              <span
                aria-hidden="true"
                className="w-12 h-12 rounded-full bg-[#101820] text-white font-mono text-sm font-bold flex items-center justify-center shrink-0"
              >
                {getCustomerInitials(customer.fullName)}
              </span>
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="eyebrow-label text-[#0A84FF] font-semibold">
                    CUSTOMER 360 PROFILE
                  </span>
                  <span className="font-mono text-[11px] text-[#64748B]">{customer.id}</span>
                </div>
                <h2 id={titleId} className="text-xl font-bold text-[#111827] truncate">
                  {customer.fullName}
                </h2>
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <StatusBadge
                    label={customer.accountStatus}
                    tone={
                      customer.accountStatus === 'vip'
                        ? 'warning'
                        : customer.accountStatus === 'restricted'
                          ? 'error'
                          : 'success'
                    }
                  />
                  <MembershipBadge tier={customer.loyaltyTier} />
                  <span className="text-[11px] text-[#64748B]">
                    Joined: {customer.joinedAtIst || 'Unavailable'}
                  </span>
                </div>
              </div>
            </div>

            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              aria-label="Close customer profile drawer"
              className="p-2 rounded-[8px] border border-[#E2E8F0] bg-white text-[#64748B] hover:text-[#111827] hover:bg-[#F1F5F9] cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </header>

          {/* Scrollable 360 Content */}
          <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
            {/* B. Contact Information */}
            <section aria-label="Contact information" className="admin-card p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#111827] flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#0A84FF]" />
                  Contact &amp; Verification Status
                </h3>
                <span className="text-[11px] text-[#64748B]">
                  Verification never inferred from field presence
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0] space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-mono uppercase text-[#64748B] flex items-center gap-1">
                      <Mail className="w-3 h-3" /> Email
                    </span>
                    <StatusBadge label={emailVerify.label} tone={emailVerify.tone} />
                  </div>
                  <p className="font-medium text-[#111827] break-all">
                    {customer.email || 'Unavailable'}
                  </p>
                </div>

                <div className="p-3 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0] space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-mono uppercase text-[#64748B] flex items-center gap-1">
                      <Phone className="w-3 h-3" /> Phone
                    </span>
                    <StatusBadge label={phoneVerify.label} tone={phoneVerify.tone} />
                  </div>
                  <p className="font-mono font-medium text-[#111827]">
                    {customer.phone || 'Unavailable'}
                  </p>
                </div>

                <div className="p-3 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-between sm:col-span-2">
                  <span className="inline-flex items-center gap-1.5 text-[#475569]">
                    <MapPin className="w-3.5 h-3.5 text-[#0A84FF]" />
                    Primary City: <strong className="text-[#111827]">{customer.city || 'Unknown'}</strong>
                  </span>
                  <span className="font-mono text-[11px] text-[#64748B]">
                    Saved Addresses:{' '}
                    <strong className="text-[#111827]">
                      {typeof customer.savedAddressesCount === 'number'
                        ? customer.savedAddressesCount
                        : 'Unknown'}
                    </strong>
                  </span>
                </div>
              </div>
            </section>

            {/* C. Order Summary */}
            <section aria-label="Order summary" className="admin-card p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#111827] flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5 text-[#0A84FF]" />
                  Order Summary
                </h3>
                <span className="text-[11px] font-mono text-[#64748B]">
                  {customer.hasIncompleteOrderHistory
                    ? 'Partial Order History · Loaded Scope'
                    : 'Loaded Profile Summary'}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {[
                  { label: 'Total Orders', value: customer.totalOrders },
                  {
                    label: 'Eligible Completed',
                    value:
                      typeof customer.eligibleCompletedOrders === 'number'
                        ? customer.eligibleCompletedOrders
                        : 'Unknown',
                  },
                  { label: 'Delivered (Loaded/Agg)', value: deliveredLoadedCount },
                  { label: 'Returned', value: returnedLoadedCount },
                  { label: 'Cancelled', value: cancelledLoadedCount },
                  { label: 'Last Purchase', value: customer.lastOrderAtIst || 'None' },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="p-2.5 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0]"
                  >
                    <span className="text-[10px] font-mono uppercase text-[#64748B] block">
                      {stat.label}
                    </span>
                    <strong className="font-mono text-xs text-[#111827] tabular-nums mt-0.5 block">
                      {stat.value}
                    </strong>
                  </div>
                ))}
              </div>
            </section>

            {/* E. Financial Overview */}
            <section aria-label="Financial overview" className="admin-card p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#111827] flex items-center gap-1.5">
                  <CreditCard className="w-3.5 h-3.5 text-[#0A84FF]" />
                  Financial Overview
                </h3>
                <span className="text-[11px] text-[#64748B]">Observed historical values only</span>
              </div>

              {!canViewSpend ? (
                <p className="text-xs text-[#64748B]">
                  Customer spending metrics are restricted for your role (`finance:read` or
                  `orders:read` required).
                </p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="p-2.5 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0]">
                    <span className="text-[10px] font-mono uppercase text-[#64748B] block">
                      Gross Spend
                    </span>
                    <strong className="font-mono text-sm text-[#111827] tabular-nums">
                      {typeof (customer.grossSpentInr ?? customer.totalSpentInr) === 'number'
                        ? formatInr((customer.grossSpentInr ?? customer.totalSpentInr)!)
                        : 'Unavailable'}
                    </strong>
                  </div>
                  <div className="p-2.5 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0]">
                    <span className="text-[10px] font-mono uppercase text-[#64748B] block">
                      Refunds
                    </span>
                    <strong className="font-mono text-sm text-[#111827] tabular-nums">
                      {typeof customer.refundedAmountInr === 'number'
                        ? formatInr(customer.refundedAmountInr)
                        : 'Unknown'}
                    </strong>
                  </div>
                  <div className="p-2.5 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0]">
                    <span className="text-[10px] font-mono uppercase text-[#64748B] block">
                      Net Spend
                    </span>
                    <strong className="font-mono text-sm text-[#111827] tabular-nums">
                      {typeof (customer.netSpentInr ?? customer.totalSpentInr) === 'number'
                        ? formatInr((customer.netSpentInr ?? customer.totalSpentInr)!)
                        : 'Unavailable'}
                    </strong>
                  </div>
                  <div className="p-2.5 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0]">
                    <span className="text-[10px] font-mono uppercase text-[#64748B] block">
                      Avg Order Value
                    </span>
                    <strong className="font-mono text-sm text-[#111827] tabular-nums">
                      {aovInr !== null ? formatInr(aovInr) : 'Unavailable'}
                    </strong>
                  </div>
                </div>
              )}
            </section>

            {/* F. Loyalty Overview */}
            <section aria-label="Loyalty overview" className="admin-card p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#111827] flex items-center gap-1.5">
                  <Award className="w-3.5 h-3.5 text-[#D97706]" />
                  Loyalty Overview (Backend-Authoritative)
                </h3>
                <StatusBadge label={loyaltyStatusMeta.label} tone={loyaltyStatusMeta.tone} />
              </div>

              <MembershipProgress customer={customer} />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px]">
                <div className="p-2.5 rounded-[8px] border border-[#E2E8F0] bg-white">
                  <span className="text-[#64748B] block">Authoritative Start / Expiry</span>
                  <strong className="text-[#111827]">
                    {customer.loyaltyStartedAtIst || 'Not set'} →{' '}
                    {customer.loyaltyExpiresAtIst || 'No expiration set'}
                  </strong>
                </div>
                <div className="p-2.5 rounded-[8px] border border-[#E2E8F0] bg-white">
                  <span className="text-[#64748B] block">Configured Benefits</span>
                  <strong className="text-[#111827]">
                    {customer.loyaltyBenefits && customer.loyaltyBenefits.length > 0
                      ? customer.loyaltyBenefits.join(' · ')
                      : 'None assigned (requires backend)'}
                  </strong>
                </div>
              </div>
            </section>

            {/* D. Purchase History & Related Navigation */}
            <section aria-label="Purchase history" className="admin-card p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#111827] flex items-center gap-1.5">
                  <ShoppingBag className="w-3.5 h-3.5 text-[#0A84FF]" />
                  Purchase History ({matchedOrders.length} Loaded Orders)
                </h3>
                {customer.orderNumbers.length > matchedOrders.length && (
                  <span className="text-[11px] text-[#D97706] font-medium">
                    Showing loaded subset ({customer.orderNumbers.length} refs)
                  </span>
                )}
              </div>

              {matchedOrders.length > 0 ? (
                <div className="space-y-2">
                  {matchedOrders.map((ord) => (
                    <div
                      key={ord.id}
                      className="p-3 rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            to={`/orders?q=${encodeURIComponent(ord.orderNumber)}`}
                            onClick={onClose}
                            className="font-mono font-bold text-[#0A84FF] hover:underline"
                          >
                            #{ord.orderNumber}
                          </Link>
                          <span className="text-[11px] text-[#64748B]">{ord.orderDateIst}</span>
                        </div>
                        <p className="text-[#475569] truncate">
                          {ord.items.map((it) => `${it.productName} (${it.size} ×${it.quantity})`).join(', ')}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          <StatusBadge
                            label={ORDER_STATUS_META[ord.orderStatus]?.label ?? ord.orderStatus}
                            tone={ORDER_STATUS_META[ord.orderStatus]?.tone ?? 'neutral'}
                          />
                          <StatusBadge
                            label={`Pay: ${PAYMENT_STATUS_META[ord.paymentStatus]?.label ?? ord.paymentStatus}`}
                            tone={PAYMENT_STATUS_META[ord.paymentStatus]?.tone ?? 'neutral'}
                          />
                          <StatusBadge
                            label={`Ship: ${SHIPPING_STATUS_META[ord.shippingStatus]?.label ?? ord.shippingStatus}`}
                            tone={SHIPPING_STATUS_META[ord.shippingStatus]?.tone ?? 'neutral'}
                          />
                        </div>
                      </div>

                      <div className="text-left sm:text-right shrink-0">
                        <strong className="font-mono text-sm text-[#111827] tabular-nums block">
                          {canViewSpend ? formatInr(ord.totalAmountInr) : 'Restricted'}
                        </strong>
                        <Link
                          to={`/orders?q=${encodeURIComponent(ord.orderNumber)}`}
                          onClick={onClose}
                          className="text-[11px] font-semibold text-[#0A84FF] hover:underline"
                        >
                          Open Order →
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              ) : customer.orderNumbers.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {customer.orderNumbers.map((num) => (
                    <Link
                      key={num}
                      to={`/orders?q=${encodeURIComponent(num)}`}
                      onClick={onClose}
                      className="px-2.5 py-1 rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] font-mono text-xs font-semibold text-[#0A84FF] hover:border-[#0A84FF]"
                    >
                      #{num} →
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="text-[#64748B]">No orders recorded for this customer in loaded scope.</p>
              )}

              {/* Existing Returns & Reviews Cross-Links */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-[#E2E8F0]">
                {canViewReturns && (
                  <div className="p-2.5 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[#475569]">
                      <RefreshCcw className="w-3.5 h-3.5 text-[#0A84FF]" />
                      Returns: <strong>{matchedReturns.length}</strong>
                    </span>
                    <Link
                      to="/returns"
                      onClick={onClose}
                      className="font-semibold text-[#0A84FF] hover:underline"
                    >
                      Open Returns →
                    </Link>
                  </div>
                )}

                {canViewReviews && (
                  <div className="p-2.5 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[#475569]">
                      <MessageSquareQuote className="w-3.5 h-3.5 text-[#0A84FF]" />
                      Reviews: <strong>{reviewSummary?.totalReviews ?? 0}</strong>
                    </span>
                    <Link
                      to={`/reviews?customerId=${encodeURIComponent(customer.id)}`}
                      onClick={onClose}
                      className="font-semibold text-[#0A84FF] hover:underline"
                    >
                      View Reviews →
                    </Link>
                  </div>
                )}
              </div>
            </section>

            {/* G. Support Tickets & Customer Activity Timeline */}
            <section aria-label="Support tickets" className="admin-card p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#111827] flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-[#0A84FF]" />
                  Support Tickets ({supportTickets.length})
                </h3>
                <Link
                  to="/support"
                  onClick={onClose}
                  className="text-[11px] font-semibold text-[#0A84FF] hover:underline"
                >
                  Open Support Desk →
                </Link>
              </div>
              {ticketsLoading ? (
                <p className="text-[#64748B]">Loading support tickets...</p>
              ) : supportTickets.length === 0 ? (
                <p className="text-[#64748B]">No support tickets linked to this customer.</p>
              ) : (
                <ul className="space-y-1.5">
                  {supportTickets.map((t) => (
                    <li
                      key={t.id}
                      className="p-2.5 rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between gap-2"
                    >
                      <div>
                        <span className="font-mono font-bold text-[#0A84FF]">{t.ticket_reference}</span>
                        <span className="ml-2 text-[10px] font-mono uppercase text-[#64748B]">
                          {new Date(t.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                        </span>
                      </div>
                      <StatusBadge
                        label={t.status}
                        tone={t.status === 'resolved' || t.status === 'closed' ? 'success' : 'warning'}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section aria-label="Customer activity" className="admin-card p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#111827] flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-[#0A84FF]" />
                  Recorded Activity History
                </h3>
                <span className="text-[11px] text-[#64748B]">
                  Linked records synced from backend
                </span>
              </div>

              {activityEvents.length === 0 ? (
                <p className="text-[#64748B]">No dated activity events available.</p>
              ) : (
                <ol className="space-y-2 border-l-2 border-[#E2E8F0] pl-3 ml-1.5">
                  {activityEvents.map((ev) => (
                    <li key={ev.id} className="space-y-0.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <strong className="text-[#111827]">{ev.label}</strong>
                        <span className="font-mono text-[10px] text-[#64748B]">
                          {ev.timestampIst}
                        </span>
                      </div>
                      <p className="text-[#64748B]">{ev.detail}</p>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>
        </aside>
      </div>
    </ModalPortal>
  );
}
