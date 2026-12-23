import { Camera, CheckCircle2, Eye, Flag } from 'lucide-react';
import { EmptyState, StatusBadge } from '@/components/common/AdminPrimitives';
import { MediaThumb, PaginationBar } from '@/components/common/CommercePrimitives';
import type { ModerationDialogState } from '@/components/reviews/ReviewModerationDialogs';
import {
  ReviewModerationBadge,
  ReviewStarMeter,
  formatReviewIstDate,
} from '@/components/reviews/ReviewPrimitives';
import type { AdminProductReview, ReviewMediaItem } from '@/types/reviews';

export function ReviewDirectoryTable({
  reviews,
  pagination,
  canModerate,
  selectedIds,
  onToggleSelect,
  onToggleSelectAllPending,
  onClearSelection,
  onInspectReview,
  onOpenLightbox,
  onRequestDialog,
  onPageChange,
  onResetFilters,
}: {
  reviews: AdminProductReview[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
  canModerate: boolean;
  selectedIds: string[];
  onToggleSelect: (id: string, checked: boolean) => void;
  onToggleSelectAllPending: (checked: boolean) => void;
  onClearSelection: () => void;
  onInspectReview: (review: AdminProductReview) => void;
  onOpenLightbox: (images: ReviewMediaItem[], index: number, productName: string) => void;
  onRequestDialog: (dialog: ModerationDialogState) => void;
  onPageChange: (nextPage: number) => void;
  onResetFilters: () => void;
}) {
  const pendingRows = reviews.filter(
    (r) => r.moderationStatus === 'pending' || r.moderationStatus === 'reported'
  );
  const allSelectableChecked =
    pendingRows.length > 0 && pendingRows.every((r) => selectedIds.includes(r.id));

  if (reviews.length === 0) {
    return (
      <div data-testid="admin-reviews-empty">
        <EmptyState
          title="No Reviews in Selected Queue"
          message="No customer reviews match your active search, rating, date range, status, or report filters."
          action={
            <button
              type="button"
              onClick={onResetFilters}
              className="px-4 py-2 rounded-[8px] bg-[#101820] hover:bg-[#0A84FF] text-white text-xs font-semibold cursor-pointer"
            >
              Clear All Filters
            </button>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Bulk Moderation Action Bar */}
      {canModerate && selectedIds.length > 0 && (
        <div
          data-testid="bulk-moderation-bar"
          className="px-4 py-3 rounded-[10px] bg-[#101820] text-white flex flex-wrap items-center justify-between gap-3 text-xs shadow-sm"
        >
          <span className="font-mono font-semibold uppercase tracking-wider">
            {selectedIds.length} review(s) selected
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                onRequestDialog({
                  mode: 'approve',
                  reviewIds: selectedIds,
                  titleLabel: `Bulk Approve ${selectedIds.length} Reviews`,
                })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-[8px] bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-semibold cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Bulk Approve &amp; Publish
            </button>
            <button
              type="button"
              onClick={() =>
                onRequestDialog({
                  mode: 'reject',
                  reviewIds: selectedIds,
                  titleLabel: `Bulk Reject ${selectedIds.length} Reviews`,
                })
              }
              className="px-3.5 py-1.5 rounded-[8px] bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold cursor-pointer"
            >
              Bulk Reject Selected
            </button>
            <button
              type="button"
              onClick={onClearSelection}
              className="px-2.5 py-1.5 text-xs text-[#CBD5E1] hover:text-white cursor-pointer"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      <div className="admin-card overflow-hidden">
        {/* Desktop Table */}
        <div className="hidden lg:block overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-mono uppercase tracking-wider text-[#64748B]">
                {canModerate && (
                  <th className="py-3 px-3 w-8">
                    <input
                      type="checkbox"
                      aria-label="Select all pending reviews on page"
                      checked={allSelectableChecked}
                      disabled={pendingRows.length === 0}
                      onChange={(e) => onToggleSelectAllPending(e.target.checked)}
                    />
                  </th>
                )}
                <th className="py-3 px-3">Review ID</th>
                <th className="py-3 px-3">Customer</th>
                <th className="py-3 px-3">Product</th>
                <th className="py-3 px-3">Rating</th>
                <th className="py-3 px-3">Review Excerpt</th>
                <th className="py-3 px-3">Media</th>
                <th className="py-3 px-3">Verified</th>
                <th className="py-3 px-3">Submitted</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3">Reports</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {reviews.map((rev) => {
                const isSelectable =
                  rev.moderationStatus === 'pending' ||
                  rev.moderationStatus === 'reported';
                const isChecked = selectedIds.includes(rev.id);

                return (
                  <tr
                    key={rev.id}
                    data-testid={`review-row-${rev.id}`}
                    className="hover:bg-[#F8FAFC] align-top transition-colors"
                  >
                    {canModerate && (
                      <td className="py-3.5 px-3">
                        <input
                          type="checkbox"
                          aria-label={`Select review ${rev.id}`}
                          disabled={!isSelectable}
                          checked={isChecked}
                          onChange={(e) => onToggleSelect(rev.id, e.target.checked)}
                        />
                      </td>
                    )}
                    <td className="py-3.5 px-3 font-mono font-bold text-[#111827] whitespace-nowrap">
                      {rev.id}
                    </td>
                    <td className="py-3.5 px-3 min-w-[130px]">
                      <p className="font-semibold text-[#111827]">
                        {rev.customerDisplayName}
                      </p>
                      <p className="font-mono text-[10px] text-[#64748B]">
                        {rev.customerId}
                      </p>
                    </td>
                    <td className="py-3.5 px-3 min-w-[190px]">
                      <div className="flex items-center gap-2.5">
                        <MediaThumb
                          src={rev.productImageUrl}
                          alt={rev.productName}
                          fallbackCode={rev.productSku}
                          sizeClass="w-10 h-12"
                        />
                        <div className="min-w-0">
                          <p className="font-semibold text-[#111827] truncate max-w-[140px]">
                            {rev.productName}
                          </p>
                          <p className="font-mono text-[10px] text-[#64748B]">
                            {rev.productSku}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <ReviewStarMeter rating={rev.rating} />
                        <span className="font-mono font-semibold text-[#111827]">
                          {rev.rating}
                        </span>
                      </div>
                    </td>
                    <td className="py-3.5 px-3 min-w-[200px] max-w-[260px]">
                      {rev.title && (
                        <p className="font-semibold text-[#111827] truncate">
                          {rev.title}
                        </p>
                      )}
                      <p className="text-[11px] text-[#475569] line-clamp-2">
                        {rev.comment}
                      </p>
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap">
                      {rev.images.length > 0 ? (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenLightbox(rev.images, 0, rev.productName)
                          }
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-[6px] bg-[#F8FAFC] border border-[#E2E8F0] font-mono text-[10px] text-[#111827] hover:border-[#0A84FF] hover:text-[#0A84FF] cursor-pointer"
                        >
                          <Camera className="w-3 h-3 text-[#0A84FF]" />
                          {rev.images.length}
                        </button>
                      ) : (
                        <span className="font-mono text-[10px] text-[#94A3B8]">—</span>
                      )}
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap">
                      {rev.verifiedPurchase === true ? (
                        <StatusBadge label="VERIFIED" tone="success" />
                      ) : (
                        <StatusBadge label="UNVERIFIED" tone="neutral" />
                      )}
                    </td>
                    <td className="py-3.5 px-3 font-mono text-[10px] text-[#64748B] whitespace-nowrap">
                      {formatReviewIstDate(rev.submittedAt)}
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap">
                      <ReviewModerationBadge status={rev.moderationStatus} />
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap">
                      {rev.reportCount > 0 ? (
                        <StatusBadge
                          label={`${rev.reportCount} REPORT${rev.reportCount > 1 ? 'S' : ''}`}
                          tone="error"
                        />
                      ) : (
                        <span className="font-mono text-[10px] text-[#94A3B8]">0</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onInspectReview(rev)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[8px] border border-[#E2E8F0] bg-white hover:border-[#0A84FF] hover:text-[#0A84FF] text-[11px] font-semibold text-[#111827] cursor-pointer"
                        >
                          <Eye className="w-3 h-3" /> Inspect
                        </button>
                        {canModerate && isSelectable && (
                          <button
                            type="button"
                            onClick={() =>
                              onRequestDialog({
                                mode: 'approve',
                                reviewIds: [rev.id],
                                titleLabel: `Approve & Publish ${rev.id}`,
                              })
                            }
                            className="px-2.5 py-1.5 rounded-[8px] bg-[#16A34A] hover:bg-[#15803D] text-white text-[11px] font-semibold cursor-pointer"
                          >
                            Approve
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Mobile / Tablet Stacked Cards (< lg) */}
        <div className="lg:hidden divide-y divide-[#E2E8F0]">
          {reviews.map((rev) => {
            const isSelectable =
              rev.moderationStatus === 'pending' ||
              rev.moderationStatus === 'reported';
            const isChecked = selectedIds.includes(rev.id);

            return (
              <div key={rev.id} className="p-4 space-y-2.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {canModerate && isSelectable && (
                      <input
                        type="checkbox"
                        aria-label={`Select review ${rev.id}`}
                        checked={isChecked}
                        onChange={(e) => onToggleSelect(rev.id, e.target.checked)}
                      />
                    )}
                    <div className="min-w-0">
                      <p className="font-mono font-bold text-[#111827]">{rev.id}</p>
                      <p className="text-[11px] text-[#64748B] truncate">
                        {rev.customerDisplayName} · {rev.productName}
                      </p>
                    </div>
                  </div>
                  <ReviewModerationBadge status={rev.moderationStatus} />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <ReviewStarMeter rating={rev.rating} />
                  {rev.verifiedPurchase === true ? (
                    <StatusBadge label="VERIFIED" tone="success" />
                  ) : (
                    <StatusBadge label="UNVERIFIED" tone="neutral" />
                  )}
                  {rev.reportCount > 0 && (
                    <StatusBadge
                      label={`${rev.reportCount} REPORT${rev.reportCount > 1 ? 'S' : ''}`}
                      tone="error"
                    />
                  )}
                </div>

                {rev.title && <p className="font-semibold text-[#111827]">{rev.title}</p>}
                <p className="text-[#475569] line-clamp-2">{rev.comment}</p>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] text-[#64748B]">
                      {formatReviewIstDate(rev.submittedAt)}
                    </span>
                    {rev.images.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenLightbox(rev.images, 0, rev.productName)
                        }
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-[6px] bg-[#F8FAFC] border border-[#E2E8F0] font-mono text-[10px] text-[#0A84FF] cursor-pointer"
                      >
                        <Camera className="w-3 h-3" /> {rev.images.length}
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onInspectReview(rev)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[8px] border border-[#E2E8F0] bg-white text-[11px] font-semibold text-[#111827] cursor-pointer"
                    >
                      <Eye className="w-3 h-3" /> Inspect
                    </button>
                    {canModerate && isSelectable && (
                      <button
                        type="button"
                        onClick={() =>
                          onRequestDialog({
                            mode: 'approve',
                            reviewIds: [rev.id],
                            titleLabel: `Approve & Publish ${rev.id}`,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[8px] bg-[#16A34A] text-white text-[11px] font-semibold cursor-pointer"
                      >
                        <Flag className="w-3 h-3 hidden" /> Approve
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="px-4 pb-4">
          <PaginationBar
            totalItems={pagination.total}
            page={pagination.page}
            pageSize={pagination.limit}
            onPageChange={onPageChange}
            scopeNote={`Page ${pagination.page} of ${pagination.totalPages}`}
          />
        </div>
      </div>
    </div>
  );
}
