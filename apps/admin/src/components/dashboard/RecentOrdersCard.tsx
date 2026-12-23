import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import {
  type BadgeTone,
  EmptyState,
  SectionCard,
  SkeletonBlock,
  StatusBadge,
} from '@/components/common/AdminPrimitives';
import type { AdminOrder, OrderStatus } from '@/types/admin';
import { formatInr, formatIstShort } from '@/utils/format';

function orderStatusTone(status: OrderStatus): BadgeTone {
  switch (status) {
    case 'delivered':
      return 'success';
    case 'shipped':
    case 'out_for_delivery':
    case 'confirmed':
      return 'accent';
    case 'payment_pending':
    case 'processing':
    case 'packed':
      return 'warning';
    case 'cancelled':
    case 'failed':
    case 'returned':
    case 'refunded':
      return 'error';
    default:
      return 'neutral';
  }
}

export function RecentOrdersCard({
  orders,
  loading = false,
  showAmounts = false,
  errorMessage = null,
}: {
  orders: AdminOrder[];
  loading?: boolean;
  showAmounts?: boolean;
  errorMessage?: string | null;
}) {
  const recent = orders.slice(0, 6);

  return (
    <SectionCard
      eyebrow="FULFILLMENT STREAM"
      title="Recent Orders"
      className="h-full flex flex-col justify-between"
      action={
        <Link
          to="/orders"
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#0A84FF] hover:text-[#0066CC]"
        >
          View All Orders <ArrowUpRight className="w-3.5 h-3.5" />
        </Link>
      }
    >
      {loading ? (
        <div className="space-y-3 py-2" role="status" aria-label="Loading recent orders">
          {[1, 2, 3, 4].map((row) => (
            <SkeletonBlock key={row} className="h-11 w-full rounded-[8px]" />
          ))}
        </div>
      ) : errorMessage ? (
        <EmptyState title="Orders Feed Unavailable" message={errorMessage} />
      ) : recent.length === 0 ? (
        <EmptyState
          title="No Recent Orders Loaded"
          message="Connect `/api/v1/admin/orders` to inspect incoming customer orders in real time."
        />
      ) : (
        <>
          {/* Compact Mobile Cards (< 640px) so 320px/390px viewports stay crisp without clipping columns */}
          <div className="sm:hidden space-y-2.5">
            {recent.map((ord) => (
              <Link
                key={ord.id}
                to="/orders"
                className="block p-3 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#CBD5E1] space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-[#0A84FF]">
                    {ord.orderNumber}
                  </span>
                  <StatusBadge
                    label={ord.orderStatus.replace(/_/g, ' ')}
                    tone={orderStatusTone(ord.orderStatus)}
                  />
                </div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-[#111827] truncate">{ord.customerName}</span>
                  {showAmounts && (<span className="font-mono font-bold text-[#111827] tabular-nums shrink-0">
                    {formatInr(ord.totalAmountInr)}
                  </span>)}
                </div>
                <p className="font-mono text-[10px] text-[#64748B]">
                  {formatIstShort(ord.orderDateIst)}
                </p>
              </Link>
            ))}
          </div>

          {/* Desktop/Tablet Clean Data Table (>= 640px) */}
          <div className="hidden sm:block overflow-x-auto -mx-2 px-2">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-[10px] font-mono uppercase tracking-[0.08em] text-[#64748B]">
                  <th className="py-2 pr-3 font-semibold">Order ID</th>
                  <th className="py-2 pr-3 font-semibold">Customer</th>
                  <th className="py-2 pr-3 font-semibold">Order Date</th>
                  <th className="py-2 pr-3 font-semibold">Status</th>
                  {showAmounts && (<th className="py-2 text-right font-semibold">Amount</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {recent.map((ord) => (
                  <tr key={ord.id} className="hover:bg-[#F8FAFC] transition-colors">
                    <td className="py-3 pr-3 font-mono font-semibold text-[#0A84FF] whitespace-nowrap">
                      <Link to="/orders" className="hover:underline">
                        {ord.orderNumber}
                      </Link>
                    </td>
                    <td className="py-3 pr-3 font-medium text-[#111827]">{ord.customerName}</td>
                    <td className="py-3 pr-3 font-mono text-[11px] text-[#64748B] whitespace-nowrap">
                      {formatIstShort(ord.orderDateIst)}
                    </td>
                    <td className="py-3 pr-3">
                      <StatusBadge
                        label={ord.orderStatus.replace(/_/g, ' ')}
                        tone={orderStatusTone(ord.orderStatus)}
                      />
                    </td>
                    {showAmounts && (<td className="py-3 text-right font-mono font-semibold text-[#111827] tabular-nums whitespace-nowrap">
                      {formatInr(ord.totalAmountInr)}
                    </td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </SectionCard>
  );
}
