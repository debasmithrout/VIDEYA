import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Package,
  RefreshCw,
  ShoppingBag,
  Truck,
} from 'lucide-react';
import {
  EmptyState,
  PageHeader,
  PermissionRequired,
  StatCard,
  StatusBadge,
} from '@/components/common/AdminPrimitives';
import {
  FilterChipBar,
  InlineFeedback,
  ModuleLoadingSkeleton,
  ModuleUnavailableState,
  PaginationBar,
  SearchField,
} from '@/components/common/CommercePrimitives';
import { OrderDetailDrawer } from '@/components/orders/OrderDetailDrawer';
import {
  ORDER_STATUS_META,
  type OrderShippingStatus,
  type OrderSortOption,
  PAYMENT_STATUS_META,
  SHIPPING_STATUS_META,
  computeOrderMetrics,
  filterAndSortOrders,
} from '@/components/orders/orderDisplayHelpers';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { useAdminStore } from '@/context/AdminStoreContext';
import type { OrderStatus, PaymentStatus } from '@/types/admin';
import { formatInr } from '@/utils/format';

const ALL_ORDER_STATUSES: OrderStatus[] = [
  'payment_pending',
  'confirmed',
  'processing',
  'packed',
  'shipped',
  'out_for_delivery',
  'delivered',
  'cancelled',
  'failed',
  'returned',
  'refunded',
];

export function OrdersContent() {
  const {
    usingDevFixtures,
    loadingLiveModules,
    liveSyncError,
    refreshLiveModules,
    orders,
    products,
    globalSearch,
    setGlobalSearch,
    updateOrderStatus,
    cancelOrder,
    refundOrder,
    fulfillOrder,
    issueDeliveryOtp,
  } = useAdminStore();
  const { hasPermission, session } = useAdminAuth();
  const canEditOrders = hasPermission('orders:write');
  const canRefund = session.role === 'OWNER';

  const [searchParams] = useSearchParams();
  const initialQuery = searchParams.get('q') ?? '';
  const initialStatus = searchParams.get('status') as OrderStatus | null;

  const [query, setQuery] = useState(initialQuery);
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>(
    initialStatus && ALL_ORDER_STATUSES.includes(initialStatus) ? initialStatus : 'all'
  );
  const [paymentFilter, setPaymentFilter] = useState<'all' | PaymentStatus>('all');
  const [shippingFilter, setShippingFilter] = useState<'all' | OrderShippingStatus>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState<OrderSortOption>('newest');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  const effectiveQuery = query || globalSearch;

  const metrics = useMemo(() => computeOrderMetrics(orders), [orders]);

  const statusCounts = useMemo(() => {
    const map: Partial<Record<OrderStatus, number>> = {};
    for (const o of orders) {
      map[o.orderStatus] = (map[o.orderStatus] ?? 0) + 1;
    }
    return map;
  }, [orders]);

  const filteredOrders = useMemo(
    () =>
      filterAndSortOrders(orders, {
        query: effectiveQuery,
        orderStatus: statusFilter,
        paymentStatus: paymentFilter,
        shippingStatus: shippingFilter,
        dateFrom,
        dateTo,
        sort: sortBy,
      }),
    [orders, effectiveQuery, statusFilter, paymentFilter, shippingFilter, dateFrom, dateTo, sortBy]
  );

  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / pageSize));
  useEffect(() => {
    if (page > totalPages) setPage(1);
  }, [page, totalPages]);

  const paginatedOrders = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredOrders.slice(start, start + pageSize);
  }, [filteredOrders, page, pageSize]);

  const activeOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) ?? null,
    [orders, selectedOrderId]
  );

  const hasActiveFilters =
    Boolean(effectiveQuery.trim()) ||
    statusFilter !== 'all' ||
    paymentFilter !== 'all' ||
    shippingFilter !== 'all' ||
    Boolean(dateFrom) ||
    Boolean(dateTo) ||
    sortBy !== 'newest';

  const resetFilters = () => {
    setQuery('');
    if (globalSearch) setGlobalSearch('');
    setStatusFilter('all');
    setPaymentFilter('all');
    setShippingFilter('all');
    setDateFrom('');
    setDateTo('');
    setSortBy('newest');
    setPage(1);
  };

  return (
    <div className="space-y-6 admin-enter">
      <PageHeader
        eyebrow="COMMERCE · ORDERS"
        title="Orders Management"
        description="Monitor Cashfree payment states, dispatch readiness, Shiprocket manifests, and full order lifecycles."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {usingDevFixtures && (
              <span className="px-2.5 py-1 rounded-[8px] bg-[#D97706]/10 border border-[#D97706]/30 text-[#B45309] font-mono text-[10px] font-semibold uppercase">
                Dev Fixtures Mode
              </span>
            )}
            <button
              type="button"
              disabled={loadingLiveModules}
              onClick={() => void refreshLiveModules()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-xs font-semibold text-[#111827] disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingLiveModules ? 'animate-spin' : ''}`} />
              Refresh Orders
            </button>
          </div>
        }
      />

      {!usingDevFixtures && liveSyncError && orders.length > 0 && (
        <InlineFeedback
          tone="warning"
          message={`Live refresh notice: ${liveSyncError}. Showing ${orders.length} previously loaded orders.`}
          action={
            <button
              type="button"
              onClick={() => void refreshLiveModules()}
              className="underline font-semibold cursor-pointer"
            >
              Retry
            </button>
          }
        />
      )}

      {!usingDevFixtures && loadingLiveModules && orders.length === 0 ? (
        <ModuleLoadingSkeleton rows={6} />
      ) : !usingDevFixtures && liveSyncError && orders.length === 0 ? (
        <ModuleUnavailableState
          title="Live Orders Unavailable"
          message={liveSyncError}
          onRetry={() => void refreshLiveModules()}
          retrying={loadingLiveModules}
        />
      ) : (
        <>
          {/* KPI Summary Cards (Loaded Scope) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <StatCard
              label="Loaded Orders"
              value={metrics.totalLoaded}
              subtext="Current API fetch scope"
              tone="accent"
              icon={<ShoppingBag className="w-4 h-4" />}
            />
            <StatCard
              label="Awaiting Dispatch"
              value={metrics.awaitingDispatchCount}
              subtext="Confirmed, processing & packed"
              tone="default"
              icon={<Package className="w-4 h-4" />}
            />
            <StatCard
              label="In Transit"
              value={metrics.inTransitCount}
              subtext="Shipped & out for delivery"
              tone="accent"
              icon={<Truck className="w-4 h-4" />}
            />
            <StatCard
              label="Delivered"
              value={metrics.deliveredCount}
              subtext="Fulfillment completed"
              tone="success"
              icon={<CheckCircle2 className="w-4 h-4" />}
            />
            <StatCard
              label="Needs Attention"
              value={metrics.attentionCount}
              subtext="Pending payment, failed or cancelled"
              tone={metrics.attentionCount > 0 ? 'warning' : 'default'}
              icon={<AlertTriangle className="w-4 h-4" />}
            />
          </div>

          {/* Filter & Search Toolbar */}
          <div className="admin-card p-4 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center gap-3">
              <SearchField
                value={query}
                onChange={(val) => {
                  setQuery(val);
                  setPage(1);
                }}
                placeholder="Search #order number, customer name, SKU or product..."
                ariaLabel="Search orders"
                className="flex-1"
              />

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <select
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value as 'all' | OrderStatus);
                    setPage(1);
                  }}
                  aria-label="Filter by order status"
                  className="px-3 py-2 bg-white border border-[#E2E8F0] rounded-[8px] text-xs font-medium text-[#111827] focus:outline-none focus:border-[#0A84FF]"
                >
                  <option value="all">All Order Statuses</option>
                  {ALL_ORDER_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {ORDER_STATUS_META[st].label}
                    </option>
                  ))}
                </select>

                <select
                  value={paymentFilter}
                  onChange={(e) => {
                    setPaymentFilter(e.target.value as 'all' | PaymentStatus);
                    setPage(1);
                  }}
                  aria-label="Filter by payment status"
                  className="px-3 py-2 bg-white border border-[#E2E8F0] rounded-[8px] text-xs font-medium text-[#111827] focus:outline-none focus:border-[#0A84FF]"
                >
                  <option value="all">All Payments</option>
                  {(Object.keys(PAYMENT_STATUS_META) as PaymentStatus[]).map((pm) => (
                    <option key={pm} value={pm}>
                      {PAYMENT_STATUS_META[pm].label}
                    </option>
                  ))}
                </select>

                <select
                  value={shippingFilter}
                  onChange={(e) => {
                    setShippingFilter(e.target.value as 'all' | OrderShippingStatus);
                    setPage(1);
                  }}
                  aria-label="Filter by shipping status"
                  className="px-3 py-2 bg-white border border-[#E2E8F0] rounded-[8px] text-xs font-medium text-[#111827] focus:outline-none focus:border-[#0A84FF]"
                >
                  <option value="all">All Fulfillment</option>
                  {(Object.keys(SHIPPING_STATUS_META) as OrderShippingStatus[]).map((sh) => (
                    <option key={sh} value={sh}>
                      {SHIPPING_STATUS_META[sh].label}
                    </option>
                  ))}
                </select>

                <select
                  value={sortBy}
                  onChange={(e) => {
                    setSortBy(e.target.value as OrderSortOption);
                    setPage(1);
                  }}
                  aria-label="Sort orders"
                  className="px-3 py-2 bg-white border border-[#E2E8F0] rounded-[8px] text-xs font-medium text-[#111827] focus:outline-none focus:border-[#0A84FF]"
                >
                  <option value="newest">Newest First</option>
                  <option value="oldest">Oldest First</option>
                  <option value="highest_total">Highest Total</option>
                  <option value="lowest_total">Lowest Total</option>
                </select>
              </div>
            </div>

            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-1">
              <FilterChipBar<'all' | OrderStatus>
                ariaLabel="Quick order status filter"
                value={statusFilter}
                onChange={(next) => {
                  setStatusFilter(next);
                  setPage(1);
                }}
                options={[
                  { id: 'all', label: 'All', count: orders.length, tone: 'default' },
                  {
                    id: 'payment_pending',
                    label: 'Payment Pending',
                    count: statusCounts.payment_pending ?? 0,
                    tone: 'warning',
                  },
                  {
                    id: 'confirmed',
                    label: 'Confirmed',
                    count: statusCounts.confirmed ?? 0,
                    tone: 'accent',
                  },
                  { id: 'packed', label: 'Packed', count: statusCounts.packed ?? 0, tone: 'accent' },
                  { id: 'shipped', label: 'Shipped', count: statusCounts.shipped ?? 0, tone: 'accent' },
                  {
                    id: 'delivered',
                    label: 'Delivered',
                    count: statusCounts.delivered ?? 0,
                    tone: 'success',
                  },
                  {
                    id: 'cancelled',
                    label: 'Cancelled',
                    count: statusCounts.cancelled ?? 0,
                    tone: 'error',
                  },
                ]}
              />

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <label className="inline-flex items-center gap-1.5 text-[#64748B]">
                  <span className="text-[11px]">From</span>
                  <input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => {
                      setDateFrom(e.target.value);
                      setPage(1);
                    }}
                    aria-label="Filter orders from date"
                    className="px-2 py-1 bg-white border border-[#E2E8F0] rounded-[6px] font-mono text-[11px] text-[#111827]"
                  />
                </label>
                <label className="inline-flex items-center gap-1.5 text-[#64748B]">
                  <span className="text-[11px]">To</span>
                  <input
                    type="date"
                    value={dateTo}
                    onChange={(e) => {
                      setDateTo(e.target.value);
                      setPage(1);
                    }}
                    aria-label="Filter orders to date"
                    className="px-2 py-1 bg-white border border-[#E2E8F0] rounded-[6px] font-mono text-[11px] text-[#111827]"
                  />
                </label>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="px-2.5 py-1 rounded-[6px] bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#111827] text-xs font-medium cursor-pointer"
                  >
                    Clear Filters
                  </button>
                )}
              </div>
            </div>
          </div>

          {filteredOrders.length === 0 ? (
            <EmptyState
              title="No matching orders"
              message={
                orders.length === 0
                  ? 'No orders have been returned by the live backend yet.'
                  : 'No loaded orders match the current search, status, payment, or date filters.'
              }
              action={
                hasActiveFilters ? (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="px-4 py-2 rounded-[8px] bg-[#0A84FF] text-white text-xs font-semibold cursor-pointer"
                  >
                    Reset All Filters
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div className="admin-card p-4 space-y-3">
              {/* Desktop Dense Table (Zero PII in overview) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] text-[10px] font-semibold uppercase tracking-[0.07em] text-[#64748B]">
                      <th className="py-2.5 pr-2">Order #</th>
                      <th className="py-2.5 px-2">Customer</th>
                      <th className="py-2.5 px-2">Items</th>
                      <th className="py-2.5 px-2">Payment</th>
                      <th className="py-2.5 px-2">Status</th>
                      <th className="py-2.5 px-2">Fulfillment</th>
                      <th className="py-2.5 px-2 text-right">Total</th>
                      <th className="py-2.5 px-2">Date</th>
                      <th className="py-2.5 pl-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9] text-xs">
                    {paginatedOrders.map((order) => {
                      const orderMeta = ORDER_STATUS_META[order.orderStatus] ?? {
                        label: order.orderStatus.replace(/_/g, ' '),
                        tone: 'neutral' as const,
                      };
                      const paymentMeta = PAYMENT_STATUS_META[order.paymentStatus] ?? {
                        label: order.paymentStatus,
                        tone: 'neutral' as const,
                      };
                      const shippingMeta = SHIPPING_STATUS_META[order.shippingStatus] ?? {
                        label: order.shippingStatus,
                        tone: 'neutral' as const,
                      };
                      const totalUnits =
                        order.items.length > 0
                          ? order.items.reduce((acc, i) => acc + i.quantity, 0)
                          : (order.itemCount ?? 0);

                      return (
                        <tr
                          key={order.id}
                          className="hover:bg-[#F8FAFC] transition-colors"
                        >
                          <td className="py-3 pr-2 font-mono font-bold text-[#111827] whitespace-nowrap">
                            #{order.orderNumber}
                          </td>
                          <td className="py-3 px-2">
                            <div className="font-semibold text-[#111827] truncate max-w-[135px]">
                              {order.customerName}
                            </div>
                            <div className="text-[10px] text-[#64748B] truncate max-w-[135px]">
                              {order.courierName || 'Standard dispatch'}
                            </div>
                          </td>
                          <td className="py-3 px-2">
                            <div className="font-medium text-[#111827] truncate max-w-[155px]">
                              {order.items[0]?.productName ??
                                (totalUnits > 0
                                  ? `${totalUnits} ${totalUnits === 1 ? 'item' : 'items'}`
                                  : 'Order items')}
                            </div>
                            <div className="text-[10px] text-[#64748B] font-mono tabular-nums">
                              {totalUnits} {totalUnits === 1 ? 'unit' : 'units'}
                              {order.items.length > 1
                                ? ` · +${order.items.length - 1}`
                                : order.items.length === 0 && totalUnits > 0
                                  ? ' · click Details'
                                  : ''}
                            </div>
                          </td>
                          <td className="py-3 px-2 whitespace-nowrap">
                            <StatusBadge
                              label={paymentMeta.label}
                              tone={paymentMeta.tone}
                            />
                          </td>
                          <td className="py-3 px-2 whitespace-nowrap">
                            <StatusBadge label={orderMeta.label} tone={orderMeta.tone} />
                          </td>
                          <td className="py-3 px-2 whitespace-nowrap">
                            <StatusBadge label={shippingMeta.label} tone={shippingMeta.tone} />
                          </td>
                          <td className="py-3 px-2 text-right font-mono font-bold text-[#111827] tabular-nums whitespace-nowrap">
                            {formatInr(order.totalAmountInr)}
                          </td>
                          <td className="py-3 px-2 font-mono text-[10px] text-[#64748B] max-w-[105px] leading-tight">
                            {order.orderDateIst}
                          </td>
                          <td className="py-3 pl-2 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setSelectedOrderId(order.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[8px] border border-[#E2E8F0] bg-white hover:border-[#0A84FF] hover:text-[#0A84FF] text-xs font-semibold text-[#111827] transition-colors cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              Details
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card Stack */}
              <div className="md:hidden space-y-3">
                {paginatedOrders.map((order) => {
                  const orderMeta = ORDER_STATUS_META[order.orderStatus] ?? {
                    label: order.orderStatus.replace(/_/g, ' '),
                    tone: 'neutral' as const,
                  };
                  const paymentMeta = PAYMENT_STATUS_META[order.paymentStatus] ?? {
                    label: order.paymentStatus,
                    tone: 'neutral' as const,
                  };
                  const shippingMeta = SHIPPING_STATUS_META[order.shippingStatus] ?? {
                    label: order.shippingStatus,
                    tone: 'neutral' as const,
                  };
                  return (
                    <div
                      key={order.id}
                      className="rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-mono text-xs font-bold text-[#111827]">
                            #{order.orderNumber}
                          </div>
                          <div className="text-xs font-semibold text-[#111827] mt-0.5">
                            {order.customerName}
                          </div>
                          <div className="text-[11px] text-[#64748B]">
                            {order.courierName || 'Standard dispatch'}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-mono text-sm font-bold text-[#111827] tabular-nums">
                            {formatInr(order.totalAmountInr)}
                          </div>
                          <div className="font-mono text-[10px] text-[#64748B]">
                            {order.orderDateIst}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusBadge label={orderMeta.label} tone={orderMeta.tone} />
                        <StatusBadge label={paymentMeta.label} tone={paymentMeta.tone} />
                        <StatusBadge label={shippingMeta.label} tone={shippingMeta.tone} />
                      </div>

                      <button
                        type="button"
                        onClick={() => setSelectedOrderId(order.id)}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-[8px] border border-[#E2E8F0] bg-white hover:border-[#0A84FF] text-xs font-semibold text-[#111827] cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Inspect Order Details
                      </button>
                    </div>
                  );
                })}
              </div>

              <PaginationBar
                totalItems={filteredOrders.length}
                page={page}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={(sz) => {
                  setPageSize(sz);
                  setPage(1);
                }}
                scopeNote="Client-side view of loaded backend orders"
              />
            </div>
          )}
        </>
      )}

      <OrderDetailDrawer
        order={activeOrder}
        products={products}
        usingDevFixtures={usingDevFixtures}
        canEditOrders={canEditOrders}
        canRefund={canRefund}
        onClose={() => setSelectedOrderId(null)}
        onUpdateStatus={updateOrderStatus}
        onCancelOrder={cancelOrder}
        onRefundOrder={refundOrder}
        onFulfillOrder={fulfillOrder}
        onIssueOtp={issueDeliveryOtp}
      />
    </div>
  );
}

export function OrdersPage() {
  return (
    <PermissionRequired permission="orders:read">
      <OrdersContent />
    </PermissionRequired>
  );
}
