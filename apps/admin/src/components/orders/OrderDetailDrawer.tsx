import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  KeyRound,
  Loader2,
  MapPin,
  PackageCheck,
  RotateCcw,
  ShieldAlert,
  Truck,
  User,
  X,
  XCircle,
} from 'lucide-react';
import { StatusBadge } from '@/components/common/AdminPrimitives';
import {
  ConfirmationDialog,
  InlineFeedback,
  MediaThumb,
  ModalPortal,
} from '@/components/common/CommercePrimitives';
import type { AdminOrder, AdminProduct, OrderStatus } from '@/types/admin';
import { fetchAdminOrderDetail } from '@/services/adminOperationsService';
import { formatInr, formatIstShort } from '@/utils/format';
import {
  NEXT_ALLOWED_ACTIONS,
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
  SHIPPING_STATUS_META,
} from './orderDisplayHelpers';

type PendingConfirmation =
  | { kind: 'status'; nextStatus: OrderStatus; label: string }
  | { kind: 'cancel' }
  | { kind: 'refund' };

export function OrderDetailDrawer({
  order,
  products,
  usingDevFixtures,
  canEditOrders,
  canRefund,
  onClose,
  onUpdateStatus,
  onCancelOrder,
  onRefundOrder,
  onFulfillOrder,
  onIssueOtp,
}: {
  order: AdminOrder | null;
  products: AdminProduct[];
  usingDevFixtures: boolean;
  canEditOrders: boolean;
  canRefund: boolean;
  onClose: () => void;
  onUpdateStatus: (orderId: string, nextStatus: OrderStatus, note?: string) => Promise<void>;
  onCancelOrder: (orderId: string, reason: string) => Promise<void>;
  onRefundOrder: (orderId: string, reason: string, amountPaise?: number) => Promise<void>;
  onFulfillOrder: (orderId: string, payload?: { preferredCourier?: string; dispatchNow?: boolean }) => Promise<void>;
  onIssueOtp: (orderId: string) => Promise<{ expiresAt: string; sent: boolean }>;
}) {
  const [actionNote, setActionNote] = useState('');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error' | 'warning'; message: string } | null>(null);
  const [confirmState, setConfirmState] = useState<PendingConfirmation | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [detailedOrder, setDetailedOrder] = useState<AdminOrder | null>(null);

  useEffect(() => {
    setActionNote('');
    setBusyAction(null);
    setFeedback(null);
    setConfirmState(null);
    setConfirmError(null);
    setDetailedOrder(null);
  }, [order?.id]);

  useEffect(() => {
    if (!order || usingDevFixtures || order.items.length > 0 || (order.itemCount ?? 0) === 0) {
      return;
    }
    let cancelled = false;
    fetchAdminOrderDetail(order.id)
      .then((detail) => {
        if (!cancelled) setDetailedOrder(detail);
      })
      .catch(() => {
        // Keep summary view visible if detail fetch fails
      });
    return () => {
      cancelled = true;
    };
  }, [order, usingDevFixtures]);

  useEffect(() => {
    if (!order) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busyAction && !confirmState) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [order, busyAction, confirmState, onClose]);

  if (!order) return null;

  const displayOrder =
    detailedOrder && detailedOrder.id === order.id
      ? {
        ...detailedOrder,
        orderStatus: order.orderStatus,
        paymentStatus: order.paymentStatus,
        shippingStatus: order.shippingStatus,
        trackingNumber: order.trackingNumber ?? detailedOrder.trackingNumber,
        courierName: order.courierName ?? detailedOrder.courierName,
      }
      : order;

  const orderMeta = ORDER_STATUS_META[displayOrder.orderStatus] ?? {
    label: displayOrder.orderStatus.replace(/_/g, ' '),
    tone: 'neutral' as const,
  };
  const paymentMeta = PAYMENT_STATUS_META[displayOrder.paymentStatus] ?? {
    label: displayOrder.paymentStatus.replace(/_/g, ' '),
    tone: 'neutral' as const,
  };
  const shippingMeta = SHIPPING_STATUS_META[displayOrder.shippingStatus] ?? {
    label: displayOrder.shippingStatus.replace(/_/g, ' '),
    tone: 'neutral' as const,
  };

  const allowedTransitions = NEXT_ALLOWED_ACTIONS[displayOrder.orderStatus] ?? [];
  const productById = new Map(products.map((p) => [p.id, p]));
  const itemsGrossInr = displayOrder.items.reduce(
    (sum, item) => sum + item.unitPriceInr * item.quantity,
    0
  );

  const runDirectAction = async (key: string, fn: () => Promise<void>, successMessage: string) => {
    if (busyAction) return;
    setBusyAction(key);
    setFeedback(null);
    try {
      await fn();
      setActionNote('');
      setFeedback({ tone: 'success', message: successMessage });
    } catch (err) {
      setFeedback({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Action failed. Verify backend availability and permissions.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmSubmit = async (reasonText: string) => {
    if (!confirmState || busyAction) return;
    setConfirmError(null);
    setBusyAction(confirmState.kind);
    try {
      if (confirmState.kind === 'cancel') {
        await onCancelOrder(order.id, reasonText || 'Cancelled by Admin');
        setFeedback({ tone: 'success', message: `Order #${order.orderNumber} cancelled.` });
      } else if (confirmState.kind === 'refund') {
        await onRefundOrder(order.id, reasonText || 'Admin full order refund');
        setFeedback({ tone: 'success', message: `Cashfree refund requested for #${order.orderNumber}.` });
      } else if (confirmState.kind === 'status') {
        await onUpdateStatus(order.id, confirmState.nextStatus, reasonText || actionNote);
        setActionNote('');
        setFeedback({
          tone: 'success',
          message: `Order #${order.orderNumber} transitioned to ${confirmState.nextStatus.replace(/_/g, ' ')}.`,
        });
      }
      setConfirmState(null);
    } catch (err) {
      setConfirmError(
        err instanceof Error ? err.message : 'Action failed. No state changes were persisted.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-50 bg-[#101820]/50 backdrop-blur-[2px] flex justify-end"
        onClick={(e) => {
          if (e.target === e.currentTarget && !busyAction) onClose();
        }}
      >
        <aside
          aria-label={`Order details #${order.orderNumber}`}
          className="w-full max-w-2xl bg-[#F5F7FA] h-full overflow-y-auto shadow-2xl border-l border-[#E2E8F0] flex flex-col"
        >
          {/* Sticky Header */}
          <div className="sticky top-0 z-10 bg-white border-b border-[#E2E8F0] px-5 py-4 flex items-start justify-between gap-3">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm font-bold text-[#111827]">
                  #{order.orderNumber}
                </span>
                <StatusBadge label={orderMeta.label} tone={orderMeta.tone} />
                <StatusBadge label={`${displayOrder.paymentProvider}: ${paymentMeta.label}`} tone={paymentMeta.tone} />
                <StatusBadge label={shippingMeta.label} tone={shippingMeta.tone} />
              </div>
              <p className="text-[11px] text-[#64748B] font-mono">
                Placed {order.orderDateIst} · Grand Total{' '}
                <strong className="text-[#111827] tabular-nums">{formatInr(order.totalAmountInr)}</strong>
              </p>
            </div>
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={onClose}
              aria-label="Close order drawer"
              className="p-2 rounded-[8px] border border-[#E2E8F0] bg-white text-[#475569] hover:text-[#111827] hover:bg-[#F8FAFC] disabled:opacity-50 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 space-y-4">
            {/* Refund Liability Notice for Cancelled/Late-Captured Orders */}
            {(displayOrder.paymentStatus === 'refund_required' ||
              (displayOrder.orderStatus === 'cancelled' &&
                displayOrder.paymentStatus === 'paid')) &&
              displayOrder.refundStatus !== 'completed' && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 bg-[#FEF3C7] border border-[#D97706]/40 rounded-[10px] p-3 text-xs text-[#92400E]"
                >
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-[#D97706]" />
                  <p className="leading-relaxed">
                    <strong>Refund Liability Open:</strong> Payment was captured for an order that requires reimbursement. Review and initiate refund via authorized <strong>OWNER</strong> controls below.
                  </p>
                </div>
              )}

            {/* Operational Guardrail */}
            <div className="flex items-start gap-2.5 bg-[#0A84FF]/8 border border-[#0A84FF]/25 rounded-[10px] p-3 text-xs text-[#0369A1]">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-[#0A84FF]" />
              <p className="leading-relaxed">
                Cashfree webhook verification is strictly authoritative for payment capture. Refunds execute server-side for{' '}
                <strong>OWNER</strong> role only; shipment dispatch and OTP challenges trigger through backend APIs.
              </p>
            </div>

            {feedback && (
              <InlineFeedback
                tone={feedback.tone}
                message={feedback.message}
                onDismiss={() => setFeedback(null)}
              />
            )}

            {/* Section 1 & 2: Customer + Shipping */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="admin-card p-4 space-y-2">
                <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#64748B]">
                  <User className="w-3.5 h-3.5 text-[#0A84FF]" />
                  Customer Summary
                </div>
                <div className="space-y-1 text-xs">
                  <div className="text-sm font-bold text-[#111827]">{order.customerName}</div>
                  <div className="font-mono text-[11px] text-[#475569] break-all">
                    {order.customerEmail}
                  </div>
                  <div className="font-mono text-[11px] text-[#475569]">{order.customerPhone}</div>
                </div>
              </div>

              <div className="admin-card p-4 space-y-2">
                <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#64748B]">
                  <MapPin className="w-3.5 h-3.5 text-[#0A84FF]" />
                  Shipping Address &amp; Dispatch
                </div>
                <div className="space-y-1 text-xs text-[#111827]">
                  <p className="leading-relaxed">{displayOrder.shippingAddress}</p>
                  <div className="pt-1 border-t border-[#F1F5F9] flex flex-wrap items-center gap-2 text-[11px] font-mono text-[#64748B]">
                    <span>Courier: {displayOrder.courierName || 'Pending assignment'}</span>
                    {displayOrder.trackingNumber && <span>· AWB: {displayOrder.trackingNumber}</span>}
                  </div>
                </div>
              </div>
            </div>

            {/* Section 3: Line Items & Financials */}
            <div className="admin-card p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#64748B]">
                  <PackageCheck className="w-3.5 h-3.5 text-[#0A84FF]" />
                  Line Items ({displayOrder.items.length})
                </div>
                <span className="text-[11px] text-[#64748B]">Verified catalog links</span>
              </div>

              <div className="divide-y divide-[#F1F5F9]">
                {displayOrder.items.map((item) => {
                  const matchedProd = productById.get(item.productId);
                  return (
                    <div
                      key={item.id || `${item.productId}-${item.sku}`}
                      className="py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <MediaThumb
                          src={matchedProd?.media.frontImage}
                          alt={item.productName}
                          fallbackCode={item.sku.slice(0, 8)}
                          sizeClass="w-10 h-10"
                        />
                        <div className="min-w-0">
                          <Link
                            to={`/products?q=${encodeURIComponent(item.productName)}`}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#111827] hover:text-[#0A84FF] truncate max-w-full"
                          >
                            <span className="truncate">{item.productName}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </Link>
                          <div className="font-mono text-[10px] text-[#64748B]">
                            {item.sku} · Size {item.size} · {item.colorName}
                            {item.isPreOrder ? ' · Pre-Order' : ''}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono text-xs font-semibold text-[#111827] tabular-nums">
                          {formatInr(item.unitPriceInr * item.quantity)}
                        </div>
                        <div className="font-mono text-[10px] text-[#64748B] tabular-nums">
                          {item.quantity} × {formatInr(item.unitPriceInr)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-3 border-t border-[#E2E8F0] grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <span className="text-[10px] uppercase text-[#64748B] font-semibold block">
                    Line Items Total
                  </span>
                  <span className="font-mono font-semibold text-[#111827] tabular-nums">
                    {formatInr(itemsGrossInr)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase text-[#64748B] font-semibold block">
                    Discount Applied
                  </span>
                  <span className="font-mono font-semibold text-[#111827] tabular-nums">
                    -{formatInr(order.discountAppliedInr)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase text-[#64748B] font-semibold block">
                    Order Total (Incl. Tax/Ship)
                  </span>
                  <span className="font-mono text-sm font-bold text-[#111827] tabular-nums">
                    {formatInr(order.totalAmountInr)}
                  </span>
                </div>
              </div>
            </div>

            {/* Section 4: Payment & Refund Summary */}
            <div className="admin-card p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#64748B]">
                  <CreditCard className="w-3.5 h-3.5 text-[#0A84FF]" />
                  Payment &amp; Refund Summary
                </div>
                <StatusBadge
                  label={`Refund: ${order.refundStatus.toUpperCase()}`}
                  tone={order.refundStatus === 'none' ? 'neutral' : 'warning'}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[8px] px-3 py-2">
                  <span className="text-[10px] text-[#64748B] uppercase block">Provider</span>
                  <span className="font-semibold text-[#111827]">{order.paymentProvider}</span>
                </div>
                <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[8px] px-3 py-2">
                  <span className="text-[10px] text-[#64748B] uppercase block">Gateway Ref</span>
                  <span className="font-mono text-[11px] text-[#111827] break-all">
                    {displayOrder.paymentRefId || '—'}
                  </span>
                </div>
                <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[8px] px-3 py-2">
                  <span className="text-[10px] text-[#64748B] uppercase block">Payment Status</span>
                  <span className="font-semibold text-[#111827]">{paymentMeta.label}</span>
                </div>
              </div>
            </div>

            {/* Section 5: Operational Actions */}
            <div className="admin-card p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#64748B]">
                  Fulfillment &amp; Lifecycle Actions
                </span>
                {!canRefund && (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#F1F5F9] text-[#64748B]">
                    Refund restricted to OWNER
                  </span>
                )}
              </div>

              {canEditOrders ? (
                <>
                  <input
                    value={actionNote}
                    onChange={(e) => setActionNote(e.target.value)}
                    disabled={Boolean(busyAction)}
                    placeholder="Optional transition audit note (used for status updates)..."
                    className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-[8px] text-xs text-[#111827] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0A84FF] focus:ring-2 focus:ring-[#0A84FF]/15"
                  />

                  <div className="flex flex-wrap items-center gap-2">
                    {allowedTransitions
                      .filter(
                        (act) =>
                          !(
                            displayOrder.paymentProvider === 'COD' &&
                            order.orderStatus === 'payment_pending' &&
                            act.next === 'confirmed'
                          )
                      )
                      .map((act) => (
                      <button
                        key={act.next}
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => {
                          if (act.tone === 'danger') {
                            setConfirmError(null);
                            setConfirmState({
                              kind: 'status',
                              nextStatus: act.next,
                              label: act.label,
                            });
                          } else {
                            void runDirectAction(
                              `status-${act.next}`,
                              () => onUpdateStatus(order.id, act.next, actionNote),
                              `Order #${order.orderNumber} updated to ${act.next.replace(/_/g, ' ')}.`
                            );
                          }
                        }}
                        className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-[8px] text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer ${act.tone === 'danger'
                          ? 'border border-[#DC2626]/35 bg-[#DC2626]/5 text-[#B91C1C] hover:bg-[#DC2626] hover:text-white'
                          : 'bg-[#101820] hover:bg-[#0A84FF] text-white'
                          }`}
                      >
                        {busyAction === `status-${act.next}` ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        {act.label}
                      </button>
                    ))}

                    {(order.orderStatus === 'confirmed' ||
                      order.orderStatus === 'processing' ||
                      order.orderStatus === 'packed') && (
                        <button
                          type="button"
                          disabled={Boolean(busyAction)}
                          onClick={() =>
                            void runDirectAction(
                              'fulfill',
                              () => onFulfillOrder(order.id, { dispatchNow: true }),
                              `Shiprocket fulfillment manifest requested for #${order.orderNumber}.`
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[8px] bg-[#0A84FF] hover:bg-[#006FE0] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                        >
                          {busyAction === 'fulfill' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Truck className="w-3.5 h-3.5" />
                          )}
                          Fulfill via Shiprocket
                        </button>
                      )}

                    {import.meta.env.VITE_ENABLE_DELIVERY_OTP_UI === 'true' &&
                      (order.orderStatus === 'shipped' ||
                        order.orderStatus === 'out_for_delivery') && (
                        <button
                          type="button"
                          disabled={Boolean(busyAction)}
                          onClick={() => {
                            if (busyAction) return;
                            setBusyAction('otp');
                            setFeedback(null);
                            void onIssueOtp(order.id)
                              .then((res) => {
                                setFeedback({
                                  tone: 'success',
                                  message: `Delivery OTP ${res.sent ? 'dispatched' : 'generated'} · expires ${formatIstShort(res.expiresAt)}.`,
                                });
                              })
                              .catch((err) => {
                                setFeedback({
                                  tone: 'error',
                                  message: err instanceof Error ? err.message : 'Delivery OTP request failed.',
                                });
                              })
                              .finally(() => setBusyAction(null));
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[8px] border border-[#0A84FF]/40 bg-[#0A84FF]/8 text-[#0369A1] hover:bg-[#0A84FF] hover:text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                        >
                          {busyAction === 'otp' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <KeyRound className="w-3.5 h-3.5" />
                          )}
                          Issue Delivery OTP
                        </button>
                      )}

                    {order.orderStatus !== 'cancelled' &&
                      order.orderStatus !== 'delivered' &&
                      order.orderStatus !== 'refunded' && (
                        <button
                          type="button"
                          disabled={Boolean(busyAction)}
                          onClick={() => {
                            setConfirmError(null);
                            setConfirmState({ kind: 'cancel' });
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[8px] border border-[#DC2626]/35 bg-white text-[#DC2626] hover:bg-[#DC2626] hover:text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Cancel Order
                        </button>
                      )}

                    {canRefund &&
                      (displayOrder.refundEligible ??
                        (displayOrder.paymentProvider === 'Cashfree' &&
                          (displayOrder.paymentStatus === 'paid' ||
                            displayOrder.paymentStatus === 'refund_required'))) &&
                      displayOrder.refundStatus !== 'completed' && (
                        <button
                          type="button"
                          disabled={Boolean(busyAction) || usingDevFixtures}
                          title={
                            usingDevFixtures
                              ? 'Disabled in Dev Fixture preview mode'
                              : 'Initiate Cashfree full refund'
                          }
                          onClick={() => {
                            setConfirmError(null);
                            setConfirmState({ kind: 'refund' });
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[8px] bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Refund (OWNER)
                        </button>
                      )}
                  </div>
                </>
              ) : (
                <p className="text-xs text-[#64748B]">
                  Read-only role: <code className="font-mono">orders:write</code> is required to modify fulfillment or status.
                </p>
              )}
            </div>

            {/* Section 6: Timeline */}
            <div className="admin-card p-4 space-y-3">
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#64748B]">
                <Clock className="w-3.5 h-3.5 text-[#0A84FF]" />
                Order Timeline ({displayOrder.timeline.length})
              </div>
              {displayOrder.timeline.length === 0 ? (
                <p className="text-xs text-[#64748B]">No timeline events recorded yet.</p>
              ) : (
                <ol className="space-y-3 border-l-2 border-[#E2E8F0] pl-4 ml-1.5">
                  {displayOrder.timeline.map((ev, idx) => (
                    <li key={ev.id || `${ev.statusLabel}-${idx}`} className="relative text-xs">
                      <span className="w-2 h-2 rounded-full bg-[#0A84FF] absolute -left-[21px] top-1.5 ring-4 ring-white" />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[#111827]">{ev.statusLabel}</span>
                        <span className="font-mono text-[10px] text-[#64748B]">
                          {ev.timestampIst}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#64748B] mt-0.5">
                        {ev.actor}
                        {ev.note ? ` — ${ev.note}` : ''}
                      </p>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        </aside>
      </div>

      <ConfirmationDialog
        open={confirmState !== null}
        tone="danger"
        busy={Boolean(busyAction)}
        title={
          confirmState?.kind === 'cancel'
            ? `Cancel Order #${order.orderNumber}?`
            : confirmState?.kind === 'refund'
              ? `Initiate Cashfree Refund for #${order.orderNumber}?`
              : `${confirmState?.label ?? 'Confirm Transition'} on #${order.orderNumber}?`
        }
        description={
          confirmState?.kind === 'refund'
            ? `This submits a full refund (${formatInr(order.totalAmountInr)}) to Cashfree server-side and records an OWNER audit entry.`
            : confirmState?.kind === 'cancel'
              ? 'This notifies the customer workflow and prevents further fulfillment actions for this order.'
              : 'This updates the operational lifecycle state and appends an audit trail entry.'
        }
        confirmLabel={
          confirmState?.kind === 'refund'
            ? 'Confirm Refund'
            : confirmState?.kind === 'cancel'
              ? 'Confirm Cancel'
              : 'Confirm Status'
        }
        reasonLabel={
          confirmState?.kind === 'cancel'
            ? 'Cancellation Reason'
            : confirmState?.kind === 'refund'
              ? 'Refund Audit Reason'
              : 'Audit Note (Optional)'
        }
        reasonPlaceholder={
          confirmState?.kind === 'cancel'
            ? 'e.g. Customer requested cancellation prior to dispatch'
            : confirmState?.kind === 'refund'
              ? 'e.g. Cancelled pre-dispatch — Cashfree refund'
              : 'Optional note for order timeline...'
        }
        reasonRequired={confirmState?.kind === 'cancel' || confirmState?.kind === 'refund'}
        initialReason={
          confirmState?.kind === 'status'
            ? actionNote
            : confirmState?.kind === 'refund'
              ? 'Customer refund via Admin'
              : ''
        }
        errorMessage={confirmError}
        onConfirm={handleConfirmSubmit}
        onCancel={() => {
          setConfirmState(null);
          setConfirmError(null);
        }}
      />
    </ModalPortal>
  );
}
