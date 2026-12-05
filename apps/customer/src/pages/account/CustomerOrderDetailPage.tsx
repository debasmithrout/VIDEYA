import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  CreditCard,
  FileText,
  MapPin,
  RefreshCcw,
} from 'lucide-react';
import { AccountShellLayout } from '@/components/account/AccountShellLayout';
import { OrderTrackingTimeline } from '@/components/account/OrderTrackingTimeline';
import { RateProductModal } from '@/components/account/RateProductModal';
import { CloudinaryImage } from '@/components/common/CloudinaryImage';
import { OrderItemReviewAction } from '@/components/reviews/OrderItemReviewAction';
import { useCustomerAuth } from '@/context/CustomerAuthContext';
import { formatInr } from '@/services/catalogService';
import {
  buildTrackingTimeline,
  fetchCustomerOrderDetail,
} from '@/services/customerOrdersService';
import { formatAccountServiceError } from '@/services/customerProfileService';
import { getReviewByOrderItem } from '@/services/reviewsService';
import type { CustomerOrder, OrderLineItem } from '@/types/account';
import type { CustomerReviewHistoryItem } from '@/types/reviews';

export function CustomerOrderDetailPage() {
  const { orderId = '' } = useParams<{ orderId: string }>();
  const { isDevPreview, simulateEmpty } = useCustomerAuth();

  const [order, setOrder] = useState<CustomerOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [billExpanded, setBillExpanded] = useState(true);
  const [ratingModalState, setRatingModalState] = useState<{
    item: OrderLineItem;
    existingReview?: CustomerReviewHistoryItem | null;
  } | null>(null);

  const loadOrder = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchCustomerOrderDetail(orderId, { isDevPreview, simulateEmpty });
      setOrder(res.data);
    } catch (err) {
      setErrorMsg(formatAccountServiceError(err, `GET /api/v1/customer/orders/${orderId}`));
    } finally {
      setLoading(false);
    }
  }, [isDevPreview, orderId, simulateEmpty]);

  useEffect(() => {
    void loadOrder();
  }, [loadOrder]);

  return (
    <AccountShellLayout
      eyebrow="ORDER SPECIFICATION & TRACKING"
      title={order ? `Order #${order.orderNumber}` : 'Order Details'}
      description="Inspect line items, shipping destination, itemized GST billing breakdown, and verified backend dispatch stages."
    >
      <div>
        <Link
          to="/account/orders"
          className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-[0.14em] text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)]"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to My Orders
        </Link>
      </div>

      {loading && (
        <div className="space-y-4">
          <div className="h-44 bg-white border border-[var(--border-subtle)] rounded-arch animate-pulse" />
          <div className="h-80 bg-white border border-[var(--border-subtle)] rounded-arch animate-pulse" />
        </div>
      )}

      {!loading && errorMsg && (
        <div
          role="alert"
          className="bg-white border border-[var(--border-strong)] border-l-4 border-l-[var(--color-fuchsia)] rounded-arch p-6 space-y-3"
        >
          <div className="flex items-start gap-2.5 text-sm">
            <AlertCircle className="w-5 h-5 text-[var(--color-fuchsia)] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-[var(--color-deep-blue)]">Unable to Load Order</p>
              <p className="text-xs text-[var(--ink-secondary)] mt-1">{errorMsg}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadOrder()}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[var(--color-deep-blue)] text-white font-mono text-xs uppercase rounded-arch cursor-pointer"
          >
            <RefreshCcw className="w-3.5 h-3.5" /> Retry
          </button>
        </div>
      )}

      {!loading && !errorMsg && !order && (
        <div className="bg-white border border-dashed border-[var(--border-strong)] rounded-arch p-10 text-center space-y-3">
          <h2 className="font-editorial text-xl font-bold text-[var(--color-deep-blue)] uppercase">
            Order Not Found
          </h2>
          <p className="text-xs text-[var(--ink-secondary)]">
            No matching order was returned for your client session.
          </p>
        </div>
      )}

      {!loading && !errorMsg && order && (
        <div className="space-y-6">
          {/* Line Items Card */}
          <section className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
              <h2 className="font-editorial text-lg font-bold text-[var(--color-deep-blue)] uppercase">
                Ordered Garments ({order.items.length})
              </h2>
              <span className="font-mono text-xs uppercase text-[var(--ink-muted)]">
                Status:{' '}
                <strong className="text-[var(--color-fuchsia)]">
                  {order.orderStatus.replace(/_/g, ' ')}
                </strong>
              </span>
            </div>

            <div className="space-y-4">
              {order.items.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col sm:flex-row gap-4 p-3.5 border border-[var(--border-subtle)] rounded-arch justify-between items-start sm:items-center"
                >
                  <div className="flex gap-4 min-w-0">
                    <Link
                      to={`/products/${item.slug}`}
                      className="w-20 aspect-[4/5] bg-[var(--color-ice-blue)] shrink-0 overflow-hidden block"
                    >
                      <CloudinaryImage
                        publicId={item.publicId}
                        alt={item.title}
                        className="w-full h-full object-cover"
                        fallbackSpec={{
                          title: item.title,
                          code: item.size,
                          tone: item.tone ?? 'navy',
                          silhouette: item.silhouette ?? 'blazer',
                        }}
                      />
                    </Link>
                    <div className="min-w-0 space-y-1">
                      <Link
                        to={`/products/${item.slug}`}
                        className="font-editorial text-base font-bold text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)]"
                      >
                        {item.title}
                      </Link>
                      <p className="text-xs text-[var(--ink-secondary)]">{item.subtitle}</p>
                      <p className="font-mono text-[11px] uppercase text-[var(--ink-muted)]">
                        SKU: {item.sku} · {item.hsnCode ? `HSN ${item.hsnCode} · ` : ''}Size {item.size} · {item.colorName} · Qty {item.quantity}
                      </p>
                      <p className="font-mono text-xs font-bold text-[var(--color-deep-blue)]">
                        {formatInr(item.lineTotalInr)}
                      </p>
                    </div>
                  </div>

                  <OrderItemReviewAction
                    orderStatus={order.orderStatus}
                    paymentStatus={order.paymentStatus}
                    item={item}
                    compact
                    onRate={(targetItem) =>
                      setRatingModalState({ item: targetItem })
                    }
                    onViewReview={async (targetItem) => {
                      const existing = await getReviewByOrderItem(
                        targetItem.id,
                        { isDevPreview }
                      );
                      if (existing) {
                        setRatingModalState({
                          item: targetItem,
                          existingReview: existing,
                        });
                      } else {
                        setErrorMsg('Unable to load submitted review details from server.');
                      }
                    }}
                  />
                </div>
              ))}
            </div>
          </section>

          {/* 7-Stage Order Tracking Timeline + Delivery OTP Verification */}
          <OrderTrackingTimeline
            stages={buildTrackingTimeline(order.timeline)}
            deliveryOtpStatus={order.deliveryOtpStatus}
            deliveryOtpVerifiedAt={order.deliveryOtpVerifiedAt}
            courierName={order.courierName}
            trackingNumber={order.trackingNumber}
          />

          {/* Address, Billing Breakdown, Payment & Invoice Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Shipping Address + Payment Method */}
            <div className="lg:col-span-5 space-y-5">
              <section className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 space-y-2.5 text-xs">
                <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] pb-2.5">
                  <MapPin className="w-4 h-4 text-[var(--color-fuchsia)]" />
                  <h2 className="font-editorial text-base font-bold text-[var(--color-deep-blue)] uppercase">
                    Shipping Address
                  </h2>
                </div>
                <p className="font-semibold text-sm text-[var(--color-deep-blue)]">
                  {order.shippingAddress.fullName} ({order.shippingAddress.addressType})
                </p>
                <p className="text-[var(--ink-secondary)] leading-relaxed">
                  {order.shippingAddress.houseFlatNumber}, {order.shippingAddress.streetArea}
                  {order.shippingAddress.landmark ? `, ${order.shippingAddress.landmark}` : ''}
                  <br />
                  {order.shippingAddress.city}, {order.shippingAddress.state} —{' '}
                  <span className="font-mono font-semibold">{order.shippingAddress.pinCode}</span>
                  <br />
                  {order.shippingAddress.country}
                </p>
                <p className="font-mono text-[var(--color-deep-blue)]">
                  Mobile: {order.shippingAddress.mobileNumber}
                </p>
              </section>

              <section className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 space-y-2.5 text-xs">
                <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] pb-2.5">
                  <CreditCard className="w-4 h-4 text-[var(--color-fuchsia)]" />
                  <h2 className="font-editorial text-base font-bold text-[var(--color-deep-blue)] uppercase">
                    Payment &amp; Invoice
                  </h2>
                </div>
                <p>
                  <span className="font-mono uppercase text-[var(--ink-muted)]">Method:</span>{' '}
                  <strong className="text-[var(--color-deep-blue)]">{order.paymentMethod}</strong>
                </p>
                <p>
                  <span className="font-mono uppercase text-[var(--ink-muted)]">Payment Status:</span>{' '}
                  <strong className="uppercase text-[var(--color-deep-blue)]">
                    {order.paymentStatus}
                  </strong>
                </p>
                <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[var(--color-deep-blue)]">
                    <FileText className="w-3.5 h-3.5 text-[var(--color-fuchsia)]" />
                    <span>{order.billing.invoiceNumber ?? 'Invoice pending backend'}</span>
                  </div>
                  <span className="px-2 py-0.5 bg-[var(--color-ice-blue)] font-mono text-[10px] uppercase rounded-sharp">
                    PDF Invoice in Phase 3/8
                  </span>
                </div>
              </section>
            </div>

            {/* Expandable Billing Breakdown */}
            <section className="lg:col-span-7 bg-white border border-[var(--border-subtle)] rounded-arch p-5 space-y-4">
              <button
                type="button"
                onClick={() => setBillExpanded((prev) => !prev)}
                className="w-full flex items-center justify-between gap-2 text-left border-b border-[var(--border-subtle)] pb-3 cursor-pointer"
              >
                <div>
                  <span className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">
                    TAX &amp; FEE BREAKDOWN
                  </span>
                  <h2 className="font-editorial text-lg font-bold text-[var(--color-deep-blue)] uppercase mt-0.5">
                    Server Billing Summary
                  </h2>
                </div>
                {billExpanded ? (
                  <ChevronUp className="w-4 h-4 text-[var(--color-deep-blue)]" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[var(--color-deep-blue)]" />
                )}
              </button>

              {billExpanded && (
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[var(--ink-secondary)]">Product Price Subtotal</span>
                    <span className="font-mono">{formatInr(order.billing.productSubtotalInr)}</span>
                  </div>
                  <div className="flex justify-between text-[var(--color-fuchsia)]">
                    <span>Product Discount</span>
                    <span className="font-mono">-{formatInr(order.billing.productDiscountInr)}</span>
                  </div>
                  {order.billing.couponDiscountInr > 0 && (
                    <div className="flex justify-between text-[var(--color-fuchsia)]">
                      <span>Coupon ({order.billing.couponCode})</span>
                      <span className="font-mono">-{formatInr(order.billing.couponDiscountInr)}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-[var(--ink-secondary)]">Delivery Fee</span>
                    <span className="font-mono">
                      {order.billing.deliveryFeeInr === 0
                        ? 'COMPLIMENTARY'
                        : formatInr(order.billing.deliveryFeeInr)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--ink-secondary)]">Packaging Fee</span>
                    <span className="font-mono">{formatInr(order.billing.packagingFeeInr)}</span>
                  </div>
                  {order.billing.otherFeeInr > 0 && (
                    <div className="flex justify-between">
                      <span className="text-[var(--ink-secondary)]">Other Applicable Fees</span>
                      <span className="font-mono">{formatInr(order.billing.otherFeeInr)}</span>
                    </div>
                  )}

                  <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1.5">
                    <div className="flex justify-between">
                      <span className="text-[var(--ink-muted)]">Taxable Value</span>
                      <span className="font-mono">{formatInr(order.billing.taxableAmountInr)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--ink-muted)]">CGST</span>
                      <span className="font-mono">{formatInr(order.billing.cgstInr)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--ink-muted)]">SGST</span>
                      <span className="font-mono">{formatInr(order.billing.sgstInr)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--ink-muted)]">IGST</span>
                      <span className="font-mono">{formatInr(order.billing.igstInr)}</span>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[var(--border-strong)] flex justify-between items-baseline">
                    <span className="font-mono text-xs font-bold uppercase text-[var(--color-deep-blue)]">
                      Final Payable Amount {order.billing.taxInclusive ? '(Incl. GST)' : ''}
                    </span>
                    <span className="font-editorial text-xl font-bold text-[var(--color-deep-blue)]">
                      {formatInr(order.billing.finalPayableInr)}
                    </span>
                  </div>
                </div>
              )}

              {/* Policy-Gated Order Actions */}
              <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-wrap gap-2">
                {order.orderStatus === 'delivered' ? (
                  <Link
                    to="/account/returns"
                    className="px-4 py-2 border border-[var(--border-strong)] hover:border-[var(--color-fuchsia)] font-mono text-[11px] uppercase tracking-[0.12em] rounded-arch text-[var(--color-deep-blue)]"
                  >
                    Return / Replacement (Phase 6)
                  </Link>
                ) : (
                  <span className="px-3 py-2 bg-[var(--color-ice-blue)]/40 font-mono text-[10px] uppercase text-[var(--ink-muted)] rounded-sharp">
                    Return &amp; Replacement unlock after backend delivery confirmation
                  </span>
                )}
              </div>
            </section>
          </div>
        </div>
      )}

      {order && ratingModalState && (
        <RateProductModal
          orderId={order.id}
          orderNumber={order.orderNumber}
          item={ratingModalState.item}
          existingReview={ratingModalState.existingReview}
          onClose={() => setRatingModalState(null)}
        />
      )}
    </AccountShellLayout>
  );
}
