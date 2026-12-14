import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Eye, Search, ShieldAlert, X } from 'lucide-react';
import {
  EmptyState,
  PageHeader,
  PermissionRequired,
  StatusBadge,
} from '@/components/common/AdminPrimitives';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { useAdminStore } from '@/context/AdminStoreContext';
import type { AdminOrder, OrderStatus } from '@/types/admin';
import { formatInr } from '@/utils/format';

const NEXT_ALLOWED_ACTIONS: Record<OrderStatus, Array<{ next: OrderStatus; label: string }>> = {
  payment_pending: [
    { next: 'confirmed', label: 'Confirm Payment' },
    { next: 'cancelled', label: 'Cancel Order' },
    { next: 'failed', label: 'Mark Payment Failed' },
  ],
  confirmed: [
    { next: 'processing', label: 'Start Processing' },
    { next: 'cancelled', label: 'Cancel Order' },
  ],
  processing: [{ next: 'packed', label: 'Mark Packed' }],
  packed: [{ next: 'shipped', label: 'Mark Shipped' }],
  shipped: [{ next: 'out_for_delivery', label: 'Out for Delivery' }],
  out_for_delivery: [{ next: 'delivered', label: 'Mark Delivered' }],
  delivered: [{ next: 'returned', label: 'Mark Returned' }],
  cancelled: [{ next: 'refunded', label: 'Mark Refunded' }],
  failed: [{ next: 'payment_pending', label: 'Re-open Pending' }],
  returned: [{ next: 'refunded', label: 'Mark Refunded' }],
  refunded: [],
};

export function OrdersPage() {
  return (
    <PermissionRequired permission="orders:read">
      <OrdersContent />
    </PermissionRequired>
  );
}

function OrdersContent() {
  const { session, hasPermission } = useAdminAuth();
  const {
    usingDevFixtures,
    orders,
    globalSearch,
    updateOrderStatus,
    cancelOrder,
    refundOrder,
    fulfillOrder,
    issueDeliveryOtp,
    liveSyncError,
  } = useAdminStore();
  const canEdit = hasPermission('orders:write');
  const isOwner = session.role === 'OWNER';
  const [issuingOtp, setIssuingOtp] = useState(false);
  const [fulfilling, setFulfilling] = useState(false);
  const [refunding, setRefunding] = useState(false);

  const [searchParams] = useSearchParams();
  const [query, setQuery] = useState(searchParams.get('q') ?? '');
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [actionNote, setActionNote] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    const q = searchParams.get('q');
    if (q !== null) setQuery(q);
  }, [searchParams]);

  useEffect(() => {
    if (!selectedOrderId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedOrderId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedOrderId]);

  const filtered = useMemo(() => {
    const q = (query || globalSearch).trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'all' && o.orderStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerEmail.toLowerCase().includes(q)
      );
    });
  }, [globalSearch, orders, query, statusFilter]);

  const activeOrder: AdminOrder | null = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) ?? null,
    [orders, selectedOrderId]
  );

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="FULFILLMENT & PAYMENT STATE"
        title="Orders Management"
        description="Inspect Cashfree payment state, variant details, shipping destination, and operational fulfillment transitions. Payment capture & Shiprocket AWB dispatch execute strictly through backend APIs."
      />

      {feedback && (
        <div className="bg-white border-l-4 border-[#DB0D75] px-4 py-3 text-xs font-medium flex items-center justify-between">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="font-mono text-[10px] uppercase text-[#DB0D75]"
          >
            DISMISS
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-4 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2 flex-1 min-w-[220px] border border-[var(--border-subtle)] px-3 py-2 rounded-sharp">
          <Search className="w-3.5 h-3.5 text-[#134371]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search order #, customer name or email..."
            className="w-full text-xs bg-transparent focus:outline-none"
          />
        </div>
        <select
          aria-label="Filter by order status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | OrderStatus)}
          className="px-3 py-2 border border-[var(--border-subtle)] bg-white text-xs font-mono uppercase rounded-sharp"
        >
          <option value="all">All Order Statuses</option>
          <option value="payment_pending">Payment Pending</option>
          <option value="confirmed">Confirmed</option>
          <option value="processing">Processing</option>
          <option value="packed">Packed</option>
          <option value="shipped">Shipped</option>
          <option value="out_for_delivery">Out for Delivery</option>
          <option value="delivered">Delivered</option>
          <option value="cancelled">Cancelled</option>
          <option value="failed">Failed</option>
          <option value="returned">Returned</option>
          <option value="refunded">Refunded</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No Matching Orders"
          message="Try clearing your search or status filter."
        />
      ) : (
        <div className="bg-white border border-[var(--border-subtle)] rounded-arch overflow-hidden card-elevation">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#134371] text-white font-mono text-[10px] uppercase tracking-[0.12em]">
                <tr>
                  <th className="py-3 px-4">Order #</th>
                  <th className="py-3 px-3">Customer</th>
                  <th className="py-3 px-3">Order Date (IST)</th>
                  <th className="py-3 px-3">Payment</th>
                  <th className="py-3 px-3">Order Status</th>
                  <th className="py-3 px-3">Shipping</th>
                  <th className="py-3 px-3 text-right">Total</th>
                  <th className="py-3 px-4 text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filtered.map((ord) => (
                  <tr key={ord.id} className="hover:bg-[#D8E2EB]/25">
                    <td className="py-3 px-4 font-mono font-bold text-[#134371]">
                      #{ord.orderNumber}
                    </td>
                    <td className="py-3 px-3">
                      <p className="font-semibold">{ord.customerName}</p>
                      <p className="font-mono text-[10px] text-[var(--ink-muted)]">
                        {ord.customerEmail}
                      </p>
                    </td>
                    <td className="py-3 px-3 font-mono text-[10px] whitespace-nowrap">
                      {ord.orderDateIst}
                    </td>
                    <td className="py-3 px-3">
                      <StatusBadge
                        label={`${ord.paymentProvider}: ${ord.paymentStatus}`}
                        tone={ord.paymentStatus === 'paid' ? 'ice' : 'fuchsia'}
                      />
                    </td>
                    <td className="py-3 px-3">
                      <StatusBadge
                        label={ord.orderStatus.replace(/_/g, ' ')}
                        tone={
                          ord.orderStatus === 'payment_pending' ||
                          ord.orderStatus === 'confirmed'
                            ? 'fuchsia'
                            : 'navy'
                        }
                      />
                    </td>
                    <td className="py-3 px-3 font-mono text-[10px] uppercase">
                      {ord.shippingStatus.replace(/_/g, ' ')}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-bold">
                      {formatInr(ord.totalAmountInr)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedOrderId(ord.id);
                          setActionNote('');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 border border-[var(--border-strong)] hover:bg-[#134371] hover:text-white font-mono text-[10px] uppercase rounded-sharp cursor-pointer"
                      >
                        <Eye className="w-3 h-3" /> Details
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Order Detail Drawer */}
      {activeOrder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Order details for #${activeOrder.orderNumber}`}
          onClick={() => setSelectedOrderId(null)}
          className="fixed inset-0 z-50 bg-[#134371]/60 flex justify-end"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-2xl h-full overflow-y-auto p-6 space-y-5 border-l border-[#134371] shadow-2xl"
          >
            <div className="flex items-start justify-between border-b border-[var(--border-subtle)] pb-4">
              <div>
                <span className="eyebrow-label text-[#DB0D75] font-semibold">
                  ORDER RECORD · {activeOrder.orderDateIst}
                </span>
                <h2 className="text-2xl font-bold text-[#134371] uppercase mt-0.5">
                  #{activeOrder.orderNumber}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrderId(null)}
                aria-label="Close order drawer"
                className="p-1.5 hover:text-[#DB0D75]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Guardrail notice */}
            <div className="p-3 bg-[#D8E2EB]/40 border border-[var(--border-subtle)] rounded-sharp flex items-start gap-2.5 text-xs">
              <ShieldAlert className="w-4 h-4 text-[#DB0D75] shrink-0 mt-0.5" />
              <span>
                Status transitions update the local state queue cleanly for UI verification. Real Cashfree
                refunds and Shiprocket tracking synchronization execute strictly on backend endpoints.
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="p-3.5 border border-[var(--border-subtle)] rounded-sharp space-y-1">
                <span className="eyebrow-label text-[var(--ink-muted)] block">CUSTOMER</span>
                <p className="font-bold text-[#134371]">{activeOrder.customerName}</p>
                <p>{activeOrder.customerEmail}</p>
                <p className="font-mono text-[11px]">{activeOrder.customerPhone}</p>
              </div>
              <div className="p-3.5 border border-[var(--border-subtle)] rounded-sharp space-y-1">
                <span className="eyebrow-label text-[var(--ink-muted)] block">SHIPPING DESTINATION</span>
                <p className="text-[#134371]">{activeOrder.shippingAddress}</p>
                <p className="font-mono text-[10px] text-[var(--ink-muted)]">
                  Courier: {activeOrder.courierName || 'Assigned upon dispatch'}
                </p>
                <p className="font-mono text-[10px]">
                  Tracking: {activeOrder.trackingNumber || 'Awaiting backend Shiprocket sync'}
                </p>
              </div>
            </div>

            {/* Line items */}
            <div className="space-y-2">
              <h3 className="font-mono text-xs font-bold uppercase text-[#134371]">
                Ordered Variants ({activeOrder.items.length})
              </h3>
              <div className="border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] rounded-sharp">
                {activeOrder.items.map((item) => (
                  <div key={item.id} className="p-3 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-semibold text-[#134371]">{item.productName}</p>
                      <p className="font-mono text-[10px] text-[var(--ink-muted)]">
                        SKU: {item.sku} · Size {item.size} · {item.colorName} · Qty {item.quantity}
                      </p>
                    </div>
                    <span className="font-mono font-bold">{formatInr(item.unitPriceInr)}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Payment & Refund summary */}
            <div className="p-3.5 bg-[#D8E2EB]/30 border border-[var(--border-subtle)] rounded-sharp grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <span className="eyebrow-label text-[var(--ink-muted)] block">PAYMENT</span>
                <strong>{activeOrder.paymentProvider} · {activeOrder.paymentStatus}</strong>
              </div>
              <div>
                <span className="eyebrow-label text-[var(--ink-muted)] block">REF ID</span>
                <span className="font-mono text-[11px]">{activeOrder.paymentRefId}</span>
              </div>
              <div>
                <span className="eyebrow-label text-[var(--ink-muted)] block">REFUND STATUS</span>
                <strong className="uppercase">{activeOrder.refundStatus}</strong>
              </div>
              <div>
                <span className="eyebrow-label text-[var(--ink-muted)] block">ORDER TOTAL</span>
                <strong className="font-mono text-sm">{formatInr(activeOrder.totalAmountInr)}</strong>
              </div>
            </div>

            {/* Actions */}
            {canEdit && (
              <div className="p-4 border border-[var(--border-strong)] rounded-arch space-y-3">
                <h3 className="font-mono text-xs font-bold uppercase text-[#134371]">
                  Operational Transitions &amp; Dispatch
                </h3>
                {liveSyncError && (
                  <p role="alert" className="text-xs text-[#DB0D75] font-medium">
                    {liveSyncError}
                  </p>
                )}
                <input
                  value={actionNote}
                  onChange={(e) => setActionNote(e.target.value)}
                  placeholder="Optional operational note for timeline..."
                  className="w-full px-3 py-2 border border-[var(--border-subtle)] rounded-sharp text-xs"
                />
                <div className="flex flex-wrap gap-2">
                  {(NEXT_ALLOWED_ACTIONS[activeOrder.orderStatus] ?? []).map((act) => (
                    <button
                      key={act.next}
                      type="button"
                      onClick={() => {
                        if (act.next === 'cancelled') {
                          const ok = window.confirm(
                            `Cancel Order #${activeOrder.orderNumber}? This action should only be executed when fulfillment has not dispatched.`
                          );
                          if (!ok) return;
                          if (!usingDevFixtures) {
                            void cancelOrder(
                              activeOrder.id,
                              actionNote.trim() || 'Cancelled by Admin order desk'
                            )
                              .then(() => {
                                setFeedback(`Order #${activeOrder.orderNumber} cancelled via API.`);
                                setActionNote('');
                              })
                              .catch((err) =>
                                setFeedback(err instanceof Error ? err.message : 'Cancel failed.')
                              );
                            return;
                          }
                        }
                        updateOrderStatus(activeOrder.id, act.next, actionNote);
                        setFeedback(`Order #${activeOrder.orderNumber} transitioned to ${act.next}.`);
                        setActionNote('');
                      }}
                      className={`px-3.5 py-2 font-mono text-xs font-semibold uppercase rounded-sharp cursor-pointer ${
                        act.next === 'cancelled'
                          ? 'bg-white border border-[#DB0D75] text-[#DB0D75] hover:bg-[#DB0D75] hover:text-white'
                          : 'bg-[#DB0D75] hover:bg-[#134371] text-white'
                      }`}
                    >
                      {act.label}
                    </button>
                  ))}

                  {(activeOrder.orderStatus === 'processing' ||
                    activeOrder.orderStatus === 'packed') && (
                    <button
                      type="button"
                      disabled={fulfilling}
                      onClick={async () => {
                        setFulfilling(true);
                        try {
                          await fulfillOrder(activeOrder.id, {
                            preferredCourier: activeOrder.courierName || undefined,
                          });
                          setFeedback(`Order #${activeOrder.orderNumber} fulfilled.`);
                          setActionNote('');
                        } catch (err) {
                          setFeedback(
                            err instanceof Error ? err.message : 'Order fulfillment failed.'
                          );
                        } finally {
                          setFulfilling(false);
                        }
                      }}
                      className="px-3.5 py-2 bg-[#134371] hover:bg-[#DB0D75] disabled:opacity-60 text-white font-mono text-xs font-semibold uppercase rounded-sharp cursor-pointer"
                    >
                      {fulfilling ? 'Fulfilling...' : 'Fulfill Order'}
                    </button>
                  )}

                  {(activeOrder.orderStatus === 'shipped' ||
                    activeOrder.orderStatus === 'out_for_delivery') && (
                    <button
                      type="button"
                      disabled={issuingOtp}
                      onClick={async () => {
                        setIssuingOtp(true);
                        try {
                          const otpRes = await issueDeliveryOtp(activeOrder.id);
                          setFeedback(
                            `Delivery OTP issued for #${activeOrder.orderNumber} (expires ${new Date(otpRes.expiresAt).toLocaleTimeString('en-IN')}).`
                          );
                        } catch (err) {
                          setFeedback(
                            err instanceof Error
                              ? err.message
                              : 'Unable to issue Delivery OTP.'
                          );
                        } finally {
                          setIssuingOtp(false);
                        }
                      }}
                      className="px-3.5 py-2 border border-[#134371] text-[#134371] hover:bg-[#134371] hover:text-white disabled:opacity-60 font-mono text-xs font-semibold uppercase rounded-sharp cursor-pointer"
                    >
                      {issuingOtp ? 'Issuing OTP...' : 'Issue Delivery OTP'}
                    </button>
                  )}

                  {isOwner &&
                    activeOrder.paymentStatus === 'refund_required' &&
                    !usingDevFixtures && (
                      <button
                        type="button"
                        disabled={refunding}
                        onClick={async () => {
                          const ok = window.confirm(
                            `Initiate server Cashfree refund for Order #${activeOrder.orderNumber}?`
                          );
                          if (!ok) return;
                          setRefunding(true);
                          try {
                            await refundOrder(
                              activeOrder.id,
                              actionNote.trim() || 'OWNER order refund execution'
                            );
                            setFeedback(`Refund submitted for #${activeOrder.orderNumber}.`);
                            setActionNote('');
                          } catch (err) {
                            setFeedback(
                              err instanceof Error ? err.message : 'Order refund failed.'
                            );
                          } finally {
                            setRefunding(false);
                          }
                        }}
                        className="px-3.5 py-2 bg-[#134371] hover:bg-[#DB0D75] disabled:opacity-60 text-white font-mono text-xs font-semibold uppercase rounded-sharp cursor-pointer"
                      >
                        {refunding ? 'Refunding...' : 'Process Cashfree Refund'}
                      </button>
                    )}
                </div>
              </div>
            )}

            {/* Order Timeline */}
            <div className="space-y-2">
              <h3 className="font-mono text-xs font-bold uppercase text-[#134371]">Order Timeline</h3>
              <ul className="space-y-2">
                {activeOrder.timeline.map((ev) => (
                  <li
                    key={ev.id}
                    className="p-3 border border-[var(--border-subtle)] rounded-sharp text-xs space-y-0.5"
                  >
                    <div className="flex justify-between font-mono text-[10px]">
                      <strong className="text-[#134371]">{ev.statusLabel}</strong>
                      <span className="text-[var(--ink-muted)]">{ev.timestampIst}</span>
                    </div>
                    <p className="text-[var(--ink-secondary)]">{ev.note}</p>
                    <p className="font-mono text-[10px] text-[var(--ink-muted)]">Actor: {ev.actor}</p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
