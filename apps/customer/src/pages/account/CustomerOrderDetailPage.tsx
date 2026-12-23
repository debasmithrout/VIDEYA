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
import { ReturnInitiationModal } from '@/components/account/ReturnInitiationModal';
import { CloudinaryImage } from '@/components/common/CloudinaryImage';
import { OrderItemReviewAction } from '@/components/reviews/OrderItemReviewAction';
import { useCustomerAuth } from '@/context/CustomerAuthContext';
import { apiClient } from '@/lib/apiClient';
import { launchCashfreeCheckout } from '@/lib/cashfreeSdk';
import { formatInr } from '@/services/catalogService';
import {
  formatCheckoutApiError,
  retryCustomerOrderPayment,
  verifyCheckoutPayment,
} from '@/services/checkoutService';
import {
  buildTrackingTimeline,
  fetchCustomerOrderDetail,
} from '@/services/customerOrdersService';
import { formatAccountServiceError } from '@/services/customerProfileService';
import {
  type CustomerDeliveryOtpStatusDto,
  formatDeliveryOtpError,
  getCustomerDeliveryOtpStatus,
  resendCustomerDeliveryOtp,
} from '@/services/deliveryOtpService';
import {
  formatCustomerReturnError,
  getOrderReturnEligibility,
} from '@/services/returnsService';
import { getReviewByOrderItem } from '@/services/reviewsService';
import type { CustomerOrder, OrderLineItem } from '@/types/account';
import type { OrderReturnEligibilityDto } from '@/types/returns';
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

  const [otpDetail, setOtpDetail] = useState<CustomerDeliveryOtpStatusDto | null>(null);
  const [otpLoading, setOtpLoading] = useState(false);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [resendingOtp, setResendingOtp] = useState(false);
  const [otpActionNotice, setOtpActionNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [otpCooldownSec, setOtpCooldownSec] = useState<number | null>(null);
  const [retryingPayment, setRetryingPayment] = useState(false);
  const [paymentNotice, setPaymentNotice] = useState<string | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [cancellingOrder, setCancellingOrder] = useState(false);
  const [cancelOrderError, setCancelOrderError] = useState<string | null>(null);

  const [eligibility, setEligibility] = useState<OrderReturnEligibilityDto | null>(null);
  const [eligibilityLoading, setEligibilityLoading] = useState(false);
  const [eligibilityError, setEligibilityError] = useState<string | null>(null);
  const [returnModalOpen, setReturnModalOpen] = useState(false);
  const [returnSubmittedBanner, setReturnSubmittedBanner] = useState<string | null>(null);

  const loadOtpStatus = useCallback(
    async (targetId: string) => {
      setOtpLoading(true);
      setOtpError(null);
      try {
        const dto = await getCustomerDeliveryOtpStatus(targetId, { isDevPreview });
        setOtpDetail(dto);
        setOtpCooldownSec(null);
      } catch (err) {
        const parsed = formatDeliveryOtpError(err);
        setOtpError(parsed.message);
      } finally {
        setOtpLoading(false);
      }
    },
    [isDevPreview]
  );

  const loadReturnEligibility = useCallback(
    async (targetId: string) => {
      setEligibilityLoading(true);
      setEligibilityError(null);
      try {
        const res = await getOrderReturnEligibility(targetId, { isDevPreview });
        setEligibility(res.data);
      } catch (err) {
        setEligibility(null);
        setEligibilityError(
          formatCustomerReturnError(
            err,
            `GET /api/v1/customer/orders/${targetId}/return-eligibility`
          )
        );
      } finally {
        setEligibilityLoading(false);
      }
    },
    [isDevPreview]
  );

  const loadOrder = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    setOtpDetail(null);
    setOtpError(null);
    setEligibility(null);
    setEligibilityError(null);
    try {
      const res = await fetchCustomerOrderDetail(orderId, { isDevPreview, simulateEmpty });
      setOrder(res.data);
      if (res.data) {
        void loadOtpStatus(res.data.id);
        if (res.data.orderStatus === 'delivered') {
          void loadReturnEligibility(res.data.id);
        }
      }
    } catch (err) {
      setErrorMsg(formatAccountServiceError(err, `GET /api/v1/customer/orders/${orderId}`));
    } finally {
      setLoading(false);
    }
  }, [isDevPreview, loadOtpStatus, loadReturnEligibility, orderId, simulateEmpty]);

  useEffect(() => {
    void loadOrder();
  }, [loadOrder]);

  const handleResendOtp = async () => {
    if (!order || resendingOtp) return;
    setResendingOtp(true);
    setOtpActionNotice(null);
    try {
      const resendRes = await resendCustomerDeliveryOtp(order.id, { isDevPreview });
      setOtpActionNotice({
        type: 'success',
        message: `Delivery OTP dispatched for #${resendRes.orderNumber}.`,
      });
      await loadOtpStatus(order.id);
    } catch (err) {
      const parsed = formatDeliveryOtpError(err);
      if (parsed.retryAfterSeconds) {
        setOtpCooldownSec(parsed.retryAfterSeconds);
      }
      setOtpActionNotice({ type: 'error', message: parsed.message });
    } finally {
      setResendingOtp(false);
    }
  };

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
          <Link className="inline-block py-3 underline text-sm" to={'/account/support?order=' + encodeURIComponent(order.id)}>Get Help With This Order</Link>
          <OrderTrackingTimeline
            stages={buildTrackingTimeline(order.timeline)}
            orderStatus={order.orderStatus}
            deliveryOtpStatus={order.deliveryOtpStatus}
            deliveryOtpVerifiedAt={order.deliveryOtpVerifiedAt}
            courierName={order.courierName}
            trackingNumber={order.trackingNumber}
            deliveryOtpDetail={otpDetail}
            otpLoading={otpLoading}
            otpError={otpError}
            resendingOtp={resendingOtp}
            otpActionNotice={otpActionNotice}
            otpCooldownRetryAfterSeconds={otpCooldownSec}
            onResendOtp={() => void handleResendOtp()}
            onRefreshOtp={() => void loadOtpStatus(order.id)}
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
                {order.paymentMethod !== 'cod' &&
                  order.orderStatus !== 'cancelled' &&
                  order.orderStatus !== 'returned' &&
                  (order.paymentStatus === 'pending' || order.paymentStatus === 'failed') &&
                  !(isDevPreview && (import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__)) && (
                    <div className="pt-2 space-y-2">
                      {paymentNotice && (
                        <p className="text-[11px] text-[var(--color-deep-blue)] font-semibold">
                          {paymentNotice}
                        </p>
                      )}
                      {paymentError && (
                        <p role="alert" className="text-[11px] text-[var(--color-fuchsia)]">
                          {paymentError}
                        </p>
                      )}
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={retryingPayment}
                          onClick={async () => {
                            setPaymentError(null);
                            setPaymentNotice(null);
                            setRetryingPayment(true);
                            try {
                              const session = await retryCustomerOrderPayment(order.id);
                              await launchCashfreeCheckout({
                                paymentSessionId: session.paymentSessionId,
                                returnUrl: `${window.location.origin}/checkout/payment-return?orderId=${encodeURIComponent(order.id)}`,
                                redirectTarget: '_modal',
                              });
                              const verified = await verifyCheckoutPayment(order.id);
                              setPaymentNotice(
                                verified.verified
                                  ? 'Payment verified successfully.'
                                  : `Current status: ${verified.paymentStatus}`
                              );
                              await loadOrder();
                            } catch (err) {
                              setPaymentError(
                                formatCheckoutApiError(
                                  err,
                                  'POST /api/v1/customer/orders/:orderId/retry-payment'
                                )
                              );
                            } finally {
                              setRetryingPayment(false);
                            }
                          }}
                          className="px-3.5 py-2 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] disabled:opacity-60 text-white font-mono text-[10px] font-semibold uppercase tracking-[0.12em] rounded-arch cursor-pointer transition-colors"
                        >
                          {retryingPayment ? 'Processing...' : 'Retry Cashfree Payment'}
                        </button>
                        <button
                          type="button"
                          disabled={retryingPayment}
                          onClick={async () => {
                            setPaymentError(null);
                            setPaymentNotice(null);
                            setRetryingPayment(true);
                            try {
                              const verified = await verifyCheckoutPayment(order.id);
                              setPaymentNotice(
                                verified.verified
                                  ? 'Payment verified successfully.'
                                  : `Server payment status: ${verified.paymentStatus}`
                              );
                              await loadOrder();
                            } catch (err) {
                              setPaymentError(
                                formatCheckoutApiError(err, 'POST /api/v1/checkout/payments/verify')
                              );
                            } finally {
                              setRetryingPayment(false);
                            }
                          }}
                          className="px-3 py-2 border border-[var(--border-strong)] hover:border-[var(--color-fuchsia)] disabled:opacity-60 text-[var(--color-deep-blue)] font-mono text-[10px] font-semibold uppercase rounded-arch cursor-pointer"
                        >
                          Verify Payment
                        </button>
                      </div>
                    </div>
                  )}
                <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[var(--color-deep-blue)]">
                    <FileText className="w-3.5 h-3.5 text-[var(--color-fuchsia)]" />
                    <span>{order.billing.invoiceNumber ?? 'Invoice pending backend'}</span>
                  </div>
                  {order.billing.invoiceAvailable ? (
                    <a
                      href={`${(import.meta.env.VITE_API_BASE_URL?.trim() || 'http://localhost:5000/api/v1').replace(/\/+$/, '')}/customer/orders/${encodeURIComponent(order.id)}/invoice/pdf`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-white font-mono text-[10px] font-semibold uppercase rounded-sharp transition-colors"
                    >
                      Download PDF
                    </a>
                  ) : (
                    <span className="px-2 py-0.5 bg-[var(--color-ice-blue)] font-mono text-[10px] uppercase rounded-sharp">
                      Invoice Pending
                    </span>
                  )}
                </div>
                {['placed', 'payment_confirmed', 'processing'].includes(order.orderStatus) && (
                  <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1.5">
                    {cancelOrderError && (
                      <p role="alert" className="text-[11px] text-rose-700 font-mono">
                        {cancelOrderError}
                      </p>
                    )}
                    <button
                      type="button"
                      disabled={cancellingOrder}
                      onClick={async () => {
                        if (!window.confirm(`Cancel order #${order.orderNumber}?`)) return;
                        setCancellingOrder(true);
                        setCancelOrderError(null);
                        try {
                          await apiClient.post(
                            `/customer/orders/${encodeURIComponent(order.id)}/cancel`,
                            {}
                          );
                          await loadOrder();
                        } catch (err) {
                          setCancelOrderError(
                            err instanceof Error ? err.message : 'Unable to cancel order.'
                          );
                        } finally {
                          setCancellingOrder(false);
                        }
                      }}
                      className="w-full py-2 border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-800 font-mono text-[10px] font-bold uppercase tracking-[0.12em] rounded-sharp cursor-pointer disabled:opacity-60 transition-colors"
                    >
                      {cancellingOrder ? 'Cancelling Order...' : 'Cancel Order'}
                    </button>
                  </div>
                )}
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

              {/* Backend Eligibility-Gated Return / Exchange Actions */}
              <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2.5 text-xs">
                {returnSubmittedBanner && (
                  <p className="p-2.5 bg-[var(--color-ice-blue)]/45 border-l-2 border-[var(--color-deep-blue)] text-[var(--color-deep-blue)]">
                    {returnSubmittedBanner}
                  </p>
                )}

                {order.orderStatus !== 'delivered' ? (
                  <span className="inline-block px-3 py-2 bg-[var(--color-ice-blue)]/40 font-mono text-[10px] uppercase text-[var(--ink-muted)] rounded-sharp">
                    Return &amp; Replacement unlock after backend delivery confirmation
                  </span>
                ) : eligibilityLoading ? (
                  <span className="inline-block font-mono text-[10px] uppercase text-[var(--ink-muted)]">
                    Checking backend return eligibility...
                  </span>
                ) : eligibilityError ? (
                  <div className="p-3 bg-[var(--color-fuchsia)]/10 border-l-2 border-[var(--color-fuchsia)] text-[var(--color-deep-blue)] space-y-1.5">
                    <p>{eligibilityError}</p>
                    <button
                      type="button"
                      onClick={() => void loadReturnEligibility(order.id)}
                      className="font-mono text-[10px] uppercase underline text-[var(--color-fuchsia)] cursor-pointer"
                    >
                      Retry Eligibility Check
                    </button>
                  </div>
                ) : eligibility?.eligible ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setReturnModalOpen(true)}
                      className="px-4 py-2 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-white font-mono text-[11px] font-semibold uppercase tracking-[0.12em] rounded-arch cursor-pointer transition-colors"
                    >
                      Request Return / Exchange
                    </button>
                    <Link
                      to="/account/returns"
                      className="px-4 py-2 border border-[var(--border-strong)] hover:border-[var(--color-fuchsia)] font-mono text-[11px] uppercase tracking-[0.12em] rounded-arch text-[var(--color-deep-blue)]"
                    >
                      View Returns &amp; Refunds
                    </Link>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="px-3 py-2 bg-[var(--color-ice-blue)]/40 font-mono text-[10px] text-[var(--ink-secondary)] rounded-sharp">
                      {eligibility?.ineligibleReason ||
                        'This order is currently ineligible for return initiation.'}
                    </span>
                    <Link
                      to="/account/returns"
                      className="font-mono text-[10px] uppercase text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] underline"
                    >
                      My Returns
                    </Link>
                  </div>
                )}
              </div>
            </section>
          </div>
        </div>
      )}

      {order && eligibility && returnModalOpen && (
        <ReturnInitiationModal
          eligibility={eligibility}
          isDevPreview={isDevPreview}
          onClose={() => setReturnModalOpen(false)}
          onSubmitted={(res) => {
            setReturnSubmittedBanner(
              `Return ${res.returnRequest.returnNumber} (${res.returnRequest.status})${res.replayed ? ' confirmed via idempotent replay' : ' submitted'}.`
            );
            void loadReturnEligibility(order.id);
          }}
        />
      )}

      {order && ratingModalState && (
        <RateProductModal
          orderId={order.id}
          orderNumber={order.orderNumber}
          item={ratingModalState.item}
          existingReview={ratingModalState.existingReview}
          onSubmitted={(result) => {
            if (!result.submitted) return;
            const createdReviewId = result.review?.id ?? `submitted-${ratingModalState.item.id}`;
            const ratedItemId = ratingModalState.item.id;
            setOrder((prev) =>
              prev
                ? {
                    ...prev,
                    items: prev.items.map((it) =>
                      it.id === ratedItemId ? { ...it, existingReviewId: createdReviewId } : it
                    ),
                  }
                : prev
            );
          }}
          onClose={() => setRatingModalState(null)}
        />
      )}
    </AccountShellLayout>
  );
}
