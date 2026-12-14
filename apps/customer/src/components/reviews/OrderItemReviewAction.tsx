import React from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Eye, Lock, Star } from 'lucide-react';
import type {
  CustomerOrderStatus,
  OrderLineItem,
  PaymentStatus,
} from '@/types/account';

interface OrderItemReviewActionProps {
  orderStatus: CustomerOrderStatus;
  paymentStatus: PaymentStatus;
  item: OrderLineItem;
  onRate: (item: OrderLineItem) => void;
  onViewReview: (item: OrderLineItem) => void;
  compact?: boolean;
}

/**
 * Shared order-item review eligibility control for My Orders & Order Detail pages.
 * Keeps delivery/refund/duplicate rules consistent in one place.
 */
export const OrderItemReviewAction: React.FC<OrderItemReviewActionProps> = ({
  orderStatus,
  paymentStatus,
  item,
  onRate,
  onViewReview,
  compact = false,
}) => {
  const isCancelledOrRefunded =
    orderStatus === 'cancelled' ||
    orderStatus === 'returned' ||
    paymentStatus === 'refunded';

  if (item.existingReviewId) {
    return (
      <div
        className={`flex flex-wrap items-center gap-2 ${
          compact ? 'justify-end' : ''
        }`}
      >
        <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-sharp bg-[#DCFCE7] border border-[#BBF7D0] text-[#166534] font-mono text-[10px] font-semibold uppercase tracking-wider">
          <CheckCircle2 className="w-3.5 h-3.5" />
          Review Submitted
        </span>
        <button
          type="button"
          onClick={() => onViewReview(item)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[var(--color-deep-blue)] text-[var(--color-deep-blue)] hover:bg-[var(--color-ice-blue)]/50 font-mono text-[10px] font-semibold uppercase tracking-wider rounded-sharp cursor-pointer transition-colors"
        >
          <Eye className="w-3.5 h-3.5" />
          View Review
        </button>
      </div>
    );
  }

  if (isCancelledOrRefunded) {
    return (
      <span
        data-testid="review-disallowed-notice"
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sharp bg-[#F8FAFC] border border-[var(--border-subtle)] text-[11px] font-mono text-[var(--ink-muted)]"
      >
        <Lock className="w-3 h-3 shrink-0" />
        Reviews unavailable for cancelled or refunded orders
      </span>
    );
  }

  if (orderStatus === 'delivered' && item.eligibleForReview) {
    return (
      <button
        type="button"
        onClick={() => onRate(item)}
        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white font-mono text-[11px] font-bold uppercase tracking-[0.14em] rounded-arch cursor-pointer transition-colors shrink-0"
      >
        <Star className="w-3.5 h-3.5 fill-current" />
        Rate Product
      </button>
    );
  }

  if (orderStatus !== 'delivered') {
    return (
      <div
        data-testid="review-pending-delivery-notice"
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sharp bg-[#F8FAFC] border border-[var(--border-subtle)] text-[11px] text-[var(--ink-muted)]"
      >
        <Lock className="w-3 h-3 shrink-0 text-[var(--color-deep-blue)]" />
        <span>You can review this product after delivery.</span>
      </div>
    );
  }

  return (
    <Link
      to="/account/reviews"
      className="text-[11px] font-mono uppercase tracking-wider text-[var(--color-deep-blue)] underline underline-offset-4"
    >
      Check Review History
    </Link>
  );
};
