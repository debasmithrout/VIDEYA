import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Package,
  RefreshCcw,
  Search,
} from 'lucide-react';
import { AccountShellLayout } from '@/components/account/AccountShellLayout';
import { RateProductModal } from '@/components/account/RateProductModal';
import { CloudinaryImage } from '@/components/common/CloudinaryImage';
import { OrderItemReviewAction } from '@/components/reviews/OrderItemReviewAction';
import { useCustomerAuth } from '@/context/CustomerAuthContext';
import { formatInr } from '@/services/catalogService';
import {
  fetchCustomerOrders,
  filterAndSortOrders,
} from '@/services/customerOrdersService';
import { formatAccountServiceError } from '@/services/customerProfileService';
import { getReviewByOrderItem } from '@/services/reviewsService';
import type {
  CustomerOrder,
  OrderFilterTab,
  OrderLineItem,
  OrderSortOrder,
} from '@/types/account';
import type { CustomerReviewHistoryItem } from '@/types/reviews';

const ORDER_TABS: Array<{ key: OrderFilterTab; label: string }> = [
  { key: 'all', label: 'All Orders' },
  { key: 'active', label: 'Active' },
  { key: 'delivered', label: 'Delivered' },
  { key: 'cancelled', label: 'Cancelled' },
  { key: 'returned', label: 'Returned' },
];

export function CustomerOrdersPage() {
  const { isDevPreview, simulateEmpty } = useCustomerAuth();
  const [searchParams] = useSearchParams();
  const rawFilter = searchParams.get('filter') as OrderFilterTab | null;
  const initialFilter: OrderFilterTab =
    rawFilter && ['all', 'active', 'delivered', 'cancelled', 'returned'].includes(rawFilter)
      ? rawFilter
      : 'all';

  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [filterTab, setFilterTab] = useState<OrderFilterTab>(initialFilter);
  useEffect(() => {
    setFilterTab(initialFilter);
  }, [initialFilter]);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<OrderSortOrder>('newest');
  const [ratingTarget, setRatingTarget] = useState<{
    orderId: string;
    orderNumber: string;
    item: OrderLineItem;
    existingReview?: CustomerReviewHistoryItem | null;
  } | null>(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchCustomerOrders({ isDevPreview, simulateEmpty });
      setOrders(res.data);
    } catch (err) {
      setErrorMsg(formatAccountServiceError(err, 'GET /api/v1/customer/orders'));
    } finally {
      setLoading(false);
    }
  }, [isDevPreview, simulateEmpty]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const visibleOrders = useMemo(
    () => filterAndSortOrders(orders, filterTab, searchQuery, sortOrder),
    [filterTab, orders, searchQuery, sortOrder]
  );

  return (
    <AccountShellLayout
      eyebrow="ORDER ARCHIVE & TRACKING"
      title="My Orders"
      description="Inspect order history, real-time Shiprocket tracking stages, delivery OTP status, and rate delivered garments."
    >
      {/* Filters, Search & Sort Controls */}
      <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-4 space-y-3">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter orders">
          {ORDER_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={filterTab === tab.key}
              onClick={() => setFilterTab(tab.key)}
              className={`px-3.5 py-2 font-mono text-[11px] uppercase tracking-[0.12em] border rounded-sharp cursor-pointer transition-colors ${
                filterTab === tab.key
                  ? 'bg-[var(--color-deep-blue)] border-[var(--color-deep-blue)] text-white font-semibold'
                  : 'bg-white border-[var(--border-strong)] text-[var(--color-deep-blue)] hover:border-[var(--color-fuchsia)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1 flex items-center bg-[var(--color-ice-blue)]/35 border border-[var(--border-strong)] rounded-arch px-3 focus-within:border-[var(--color-fuchsia)]">
            <Search className="w-4 h-4 text-[var(--color-deep-blue)] shrink-0" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by Order ID or product name..."
              aria-label="Search orders"
              className="w-full px-2.5 py-2 text-xs bg-transparent text-[var(--color-deep-blue)] focus:outline-none"
            />
          </div>

          <select data-glass-sort=""
            aria-label="Sort orders"
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value as OrderSortOrder)}
            className="px-3.5 py-2 bg-white border border-[var(--border-strong)] rounded-arch font-mono text-xs text-[var(--color-deep-blue)] focus:outline-none focus:border-[var(--color-fuchsia)] cursor-pointer"
          >
            <option value="newest">Sort: Newest First</option>
            <option value="oldest">Sort: Oldest First</option>
          </select>
        </div>
      </div>

      {/* Loading Skeleton */}
      {loading && (
        <div className="space-y-4">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-44 bg-white border border-[var(--border-subtle)] rounded-arch animate-pulse"
            />
          ))}
        </div>
      )}

      {/* Error State + Retry */}
      {!loading && errorMsg && (
        <div
          role="alert"
          className="bg-white border border-[var(--border-strong)] border-l-4 border-l-[var(--color-fuchsia)] rounded-arch p-6 space-y-3"
        >
          <div className="flex items-start gap-2.5 text-sm text-[var(--color-deep-blue)]">
            <AlertCircle className="w-5 h-5 text-[var(--color-fuchsia)] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Could Not Load Orders</p>
              <p className="text-xs text-[var(--ink-secondary)] mt-1">{errorMsg}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadOrders()}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-white font-mono text-xs uppercase tracking-[0.14em] rounded-arch cursor-pointer transition-colors"
          >
            <RefreshCcw className="w-3.5 h-3.5" /> Retry
          </button>
        </div>
      )}

      {/* Empty State */}
      {!loading && !errorMsg && visibleOrders.length === 0 && (
        <div className="bg-white border border-dashed border-[var(--border-strong)] rounded-arch p-10 text-center space-y-3">
          <Package className="w-7 h-7 text-[var(--color-deep-blue)] mx-auto" />
          <h2 className="font-editorial text-xl font-bold text-[var(--color-deep-blue)] uppercase">
            {orders.length === 0 ? "You haven't placed any orders yet." : 'No Matching Orders'}
          </h2>
          <p className="text-xs text-[var(--ink-secondary)] max-w-md mx-auto">
            {orders.length === 0
              ? 'Your confirmed orders, delivery tracking timelines, and GST invoices will appear here.'
              : 'Try adjusting your order filter tab or search terms.'}
          </p>
          {orders.length === 0 ? (
            <Link
              to="/collections/all"
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-arch transition-colors"
            >
              Browse Catalog <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => {
                setFilterTab('all');
                setSearchQuery('');
              }}
              className="px-4 py-2 border border-[var(--border-strong)] font-mono text-xs uppercase rounded-arch hover:border-[var(--color-fuchsia)] cursor-pointer"
            >
              Reset Order Filters
            </button>
          )}
        </div>
      )}

      {/* Order Cards */}
      {!loading && !errorMsg && visibleOrders.length > 0 && (
        <div className="space-y-4">
          {visibleOrders.map((order) => {
            const firstItem = order.items[0];
            const isDelivered = order.orderStatus === 'delivered';
            return (
              <article
                key={order.id}
                data-order-number={order.orderNumber}
                className="bg-white border border-[var(--border-subtle)] rounded-arch overflow-hidden"
              >
                {/* Card Header */}
                <div className="px-4 sm:px-6 py-3.5 bg-[var(--color-ice-blue)]/40 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
                    <div>
                      <span className="font-mono text-[10px] uppercase text-[var(--ink-muted)] block">
                        ORDER ID
                      </span>
                      <span className="font-mono font-bold text-[var(--color-deep-blue)]">
                        #{order.orderNumber}
                      </span>
                    </div>
                    <div>
                      <span className="font-mono text-[10px] uppercase text-[var(--ink-muted)] block">
                        ORDER DATE
                      </span>
                      <span className="font-mono text-[var(--color-deep-blue)]">
                        {new Date(order.orderDate).toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </span>
                    </div>
                    <div>
                      <span className="font-mono text-[10px] uppercase text-[var(--ink-muted)] block">
                        PAYMENT
                      </span>
                      <span className="font-mono uppercase font-semibold text-[var(--color-deep-blue)]">
                        {order.paymentStatus}
                      </span>
                    </div>
                  </div>

                  <span
                    className={`px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.12em] rounded-sharp ${
                      isDelivered
                        ? 'bg-[var(--color-deep-blue)] text-white'
                        : order.orderStatus === 'returned' || order.orderStatus === 'cancelled'
                        ? 'bg-[var(--color-ice-blue)] text-[var(--color-deep-blue)] border border-[var(--border-strong)]'
                        : 'bg-[var(--color-fuchsia)] text-white'
                    }`}
                  >
                    {order.orderStatus.replace(/_/g, ' ')}
                  </span>
                </div>

                {/* Card Body */}
                <div className="p-4 sm:p-6 flex flex-col sm:flex-row gap-4 justify-between items-start sm:items-center">
                  {firstItem ? (
                    <div className="flex gap-4 min-w-0">
                      <div className="w-20 aspect-[4/5] bg-[var(--color-ice-blue)] shrink-0 overflow-hidden">
                        <CloudinaryImage
                          publicId={firstItem.publicId}
                          alt={firstItem.title}
                          className="w-full h-full object-cover"
                          fallbackSpec={{
                            title: firstItem.title,
                            code: firstItem.size,
                            tone: firstItem.tone ?? 'navy',
                            silhouette: firstItem.silhouette ?? 'blazer',
                          }}
                        />
                      </div>
                      <div className="min-w-0 space-y-1">
                        <h2 className="font-editorial text-base sm:text-lg font-bold text-[var(--color-deep-blue)] truncate">
                          {firstItem.title}
                          {order.items.length > 1 ? ` + ${order.items.length - 1} more` : ''}
                        </h2>
                        <p className="font-mono text-xs text-[var(--ink-secondary)]">
                          Size {firstItem.size} · Qty {firstItem.quantity} ·{' '}
                          <strong className="text-[var(--color-deep-blue)]">
                            {formatInr(order.billing.finalPayableInr)}
                          </strong>
                        </p>
                        <p className="text-xs text-[var(--ink-muted)]">
                          {order.estimatedDeliveryText}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="min-w-0 space-y-1">
                      <h2 className="font-editorial text-base sm:text-lg font-bold text-[var(--color-deep-blue)]">
                        Order #{order.orderNumber}
                      </h2>
                      <p className="font-mono text-xs text-[var(--ink-secondary)]">
                        Total:{' '}
                        <strong className="text-[var(--color-deep-blue)]">
                          {formatInr(order.billing.finalPayableInr)}
                        </strong>
                      </p>
                      <p className="text-xs text-[var(--ink-muted)]">
                        {order.estimatedDeliveryText}
                      </p>
                    </div>
                  )}

                  <div className="flex flex-wrap sm:flex-col items-stretch sm:items-end gap-2 w-full sm:w-auto">
                    <Link
                      to={`/account/orders/${encodeURIComponent(order.id)}`}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-white font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-arch transition-colors"
                    >
                      View Details <ArrowRight className="w-3.5 h-3.5" />
                    </Link>

                    <Link className="inline-block py-3 underline text-sm" to={'/account/support?order=' + encodeURIComponent(order.id)}>Get Help With This Order</Link>
                    {order.items.length === 1 && firstItem && (
                      <OrderItemReviewAction
                        orderStatus={order.orderStatus}
                        paymentStatus={order.paymentStatus}
                        item={firstItem}
                        compact
                        onRate={(targetItem) =>
                          setRatingTarget({
                            orderId: order.id,
                            orderNumber: order.orderNumber,
                            item: targetItem,
                          })
                        }
                        onViewReview={async (targetItem) => {
                          const existing = await getReviewByOrderItem(
                            targetItem.id,
                            { isDevPreview }
                          );
                          if (existing) {
                            setRatingTarget({
                              orderId: order.id,
                              orderNumber: order.orderNumber,
                              item: targetItem,
                              existingReview: existing,
                            });
                          } else {
                            setErrorMsg('Unable to load submitted review details right now. Please try again later.');
                          }
                        }}
                      />
                    )}
                  </div>
                </div>

                {order.items.length > 1 && (
                  <div className="px-4 sm:px-6 py-3 bg-[var(--color-ice-blue)]/20 border-t border-[var(--border-subtle)] space-y-2">
                    <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                      Per-Item Review Status ({order.items.length} garments)
                    </p>
                    <div className="space-y-2">
                      {order.items.map((lineItem) => (
                        <div
                          key={lineItem.id}
                          className="flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <span className="font-medium text-[var(--color-deep-blue)] truncate">
                            {lineItem.title} · Size {lineItem.size} ({lineItem.colorName})
                          </span>
                          <OrderItemReviewAction
                            orderStatus={order.orderStatus}
                            paymentStatus={order.paymentStatus}
                            item={lineItem}
                            compact
                            onRate={(targetItem) =>
                              setRatingTarget({
                                orderId: order.id,
                                orderNumber: order.orderNumber,
                                item: targetItem,
                              })
                            }
                            onViewReview={async (targetItem) => {
                              const existing = await getReviewByOrderItem(
                                targetItem.id,
                                { isDevPreview }
                              );
                              if (existing) {
                                setRatingTarget({
                                  orderId: order.id,
                                  orderNumber: order.orderNumber,
                                  item: targetItem,
                                  existingReview: existing,
                                });
                              } else {
                                setErrorMsg(
                                  'Unable to load submitted review details right now. Please try again later.'
                                );
                              }
                            }}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {ratingTarget && (
        <RateProductModal
          orderId={ratingTarget.orderId}
          orderNumber={ratingTarget.orderNumber}
          item={ratingTarget.item}
          existingReview={ratingTarget.existingReview}
          onSubmitted={(result) => {
            if (!result.submitted) return;
            const createdReviewId = result.review?.id ?? `submitted-${ratingTarget.item.id}`;
            const ratedOrderId = ratingTarget.orderId;
            const ratedItemId = ratingTarget.item.id;
            setOrders((prev) =>
              prev.map((o) =>
                o.id === ratedOrderId
                  ? {
                      ...o,
                      items: o.items.map((it) =>
                        it.id === ratedItemId ? { ...it, existingReviewId: createdReviewId } : it
                      ),
                    }
                  : o
              )
            );
          }}
          onClose={() => setRatingTarget(null)}
        />
      )}
    </AccountShellLayout>
  );
}
