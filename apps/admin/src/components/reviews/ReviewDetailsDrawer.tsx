import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  Flag,
  History,
  Loader2,
  MessageSquare,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { StatusBadge } from '@/components/common/AdminPrimitives';
import {
  ReviewModerationBadge,
  ReviewStarMeter,
  formatReviewIstDate,
} from '@/components/reviews/ReviewPrimitives';
import type { ModerationDialogState } from '@/components/reviews/ReviewModerationDialogs';
import type { AdminProductReview, ReviewMediaItem } from '@/types/reviews';

interface ReviewDetailsDrawerProps {
  review: AdminProductReview;
  canModerate: boolean;
  canRespond: boolean;
  canViewPii: boolean;
  canViewHistory: boolean;
  mutationBusy: boolean;
  onClose: () => void;
  onOpenLightbox: (images: ReviewMediaItem[], initialIndex: number, title: string) => void;
  onRequestDialog: (dialog: ModerationDialogState) => void;
  onSubmitResponse: (reviewId: string, message: string) => Promise<boolean>;
  onUpdateResponse: (responseId: string, reviewId: string, message: string) => Promise<boolean>;
  onDeleteResponse: (responseId: string, reviewId: string) => Promise<boolean>;
}

const RESPONSE_MAX_CHARS = 500;

export function ReviewDetailsDrawer({
  review,
  canModerate,
  canRespond,
  canViewPii,
  canViewHistory,
  mutationBusy,
  onClose,
  onOpenLightbox,
  onRequestDialog,
  onSubmitResponse,
  onUpdateResponse,
  onDeleteResponse,
}: ReviewDetailsDrawerProps) {
  const [responseText, setResponseText] = useState(
    review.officialResponse?.message ?? ''
  );
  const [isEditingResponse, setIsEditingResponse] = useState(
    !review.officialResponse
  );
  const [previewResponse, setPreviewResponse] = useState(false);
  const [responseError, setResponseError] = useState<string | null>(null);

  useEffect(() => {
    setResponseText(review.officialResponse?.message ?? '');
    setIsEditingResponse(!review.officialResponse);
    setPreviewResponse(false);
    setResponseError(null);
  }, [review]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleSaveResponse = async () => {
    if (mutationBusy) return;
    const trimmed = responseText.trim();
    if (trimmed.length < 10) {
      setResponseError('Official response must contain at least 10 characters.');
      return;
    }
    if (trimmed.length > RESPONSE_MAX_CHARS) {
      setResponseError(`Official response cannot exceed ${RESPONSE_MAX_CHARS} characters.`);
      return;
    }
    setResponseError(null);
    const ok = review.officialResponse
      ? await onUpdateResponse(review.officialResponse.id, review.id, trimmed)
      : await onSubmitResponse(review.id, trimmed);
    if (ok) {
      setIsEditingResponse(false);
      setPreviewResponse(false);
    }
  };

  const canPublishReview =
    review.moderationStatus === 'pending' || review.moderationStatus === 'reported';

  return (
    <div
      className="fixed inset-0 z-50 bg-[#134371]/55 backdrop-blur-xs flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={`Review details ${review.id}`}
      data-testid="review-details-drawer"
      onClick={onClose}
    >
      <aside
        className="bg-white w-full max-w-2xl h-full overflow-y-auto border-l-2 border-[#134371] shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 px-6 py-4 bg-[#134371] text-white flex items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#D8E2EB]">
                Review {review.id}
              </span>
              <ReviewModerationBadge status={review.moderationStatus} />
              {review.isDevFixture && (
                <span className="px-2 py-0.5 bg-white/15 text-[10px] font-mono uppercase rounded-sharp">
                  DEV FIXTURE
                </span>
              )}
            </div>
            <h2 className="text-lg font-bold mt-1 leading-tight">
              {review.title || 'Customer Garment Review'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close review details"
            className="p-1.5 rounded-sharp border border-white/25 hover:bg-[#DB0D75] hover:border-[#DB0D75] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-6 text-xs flex-1">
          {/* Customer & Order + Product Two-Column Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Customer Information */}
            <section className="p-4 rounded-arch bg-[#F8FAFC] border border-[var(--border-subtle)] space-y-2">
              <span className="eyebrow-label text-[#DB0D75] font-semibold block">
                CUSTOMER &amp; ORDER REFERENCE
              </span>
              <p className="text-sm font-bold text-[#134371]">
                {review.customerDisplayName}
              </p>
              <p className="font-mono text-[11px] text-[var(--ink-secondary)]">
                ID: {review.customerId}
              </p>
              {review.customerEmail && (
                <p
                  data-testid="drawer-customer-email"
                  className="font-mono text-[11px] text-[#134371]"
                >
                  Email: {review.customerEmail}{' '}
                  {!canViewPii && (
                    <span className="text-[10px] text-[var(--ink-muted)]">(Masked)</span>
                  )}
                </p>
              )}
              {review.orderNumber ? (
                <div className="pt-1 flex flex-wrap items-center gap-2">
                  <Link
                    to={`/orders?q=${encodeURIComponent(review.orderNumber)}`}
                    className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-[#134371] hover:text-[#DB0D75] underline underline-offset-4"
                  >
                    Order #{review.orderNumber} <ExternalLink className="w-3 h-3" />
                  </Link>
                  {review.purchaseDateIst && (
                    <span className="text-[11px] text-[var(--ink-muted)]">
                      ({review.purchaseDateIst})
                    </span>
                  )}
                </div>
              ) : (
                <p className="text-[11px] text-[var(--ink-muted)]">
                  No linked order record
                </p>
              )}
              {review.deliveryStatus && (
                <p className="font-mono text-[10px] uppercase text-[var(--ink-secondary)]">
                  Delivery Status: <strong>{review.deliveryStatus.replace(/_/g, ' ')}</strong>
                </p>
              )}
            </section>

            {/* Product Information */}
            <section className="p-4 rounded-arch bg-[#F8FAFC] border border-[var(--border-subtle)] flex gap-3 items-start">
              <img
                src={review.productImageUrl}
                alt={review.productName}
                className="w-16 h-20 object-cover rounded-sharp border border-[var(--border-subtle)] bg-[#D8E2EB]/40 shrink-0"
              />
              <div className="min-w-0 space-y-1">
                <span className="eyebrow-label text-[#DB0D75] font-semibold block">
                  PRODUCT DETAILS
                </span>
                <p className="text-sm font-bold text-[#134371] truncate">
                  {review.productName}
                </p>
                <p className="font-mono text-[11px] text-[var(--ink-secondary)]">
                  SKU: {review.productSku} • {review.productId}
                </p>
                <p className="text-[11px] text-[var(--ink-secondary)] capitalize">
                  Category: {review.productCategory}
                  {review.purchasedSize ? ` • Size ${review.purchasedSize}` : ''}
                  {review.purchasedVariant ? ` • ${review.purchasedVariant}` : ''}
                </p>
                <Link
                  to={`/products?q=${encodeURIComponent(review.productSku)}`}
                  className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-[#134371] hover:text-[#DB0D75] underline underline-offset-4 pt-0.5"
                >
                  Open in Products <ExternalLink className="w-3 h-3" />
                </Link>
              </div>
            </section>
          </div>

          {/* Review Ratings & Body */}
          <section className="p-5 rounded-arch border border-[var(--border-subtle)] bg-white space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
              <div className="flex flex-wrap items-center gap-2.5">
                <ReviewStarMeter rating={review.rating} size={16} />
                <span className="font-mono font-bold text-sm text-[#134371]">
                  {review.rating} / 5
                </span>
                {review.verifiedPurchase === true ? (
                  <StatusBadge label="VERIFIED PURCHASE" tone="navy" />
                ) : (
                  <StatusBadge label="UNVERIFIED" tone="neutral" />
                )}
              </div>
              <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                Submitted: {formatReviewIstDate(review.submittedAt)}
              </span>
            </div>

            {review.title && (
              <h3 className="text-sm font-bold text-[#134371]">{review.title}</h3>
            )}

            <p className="text-xs sm:text-[13px] leading-relaxed text-[var(--ink-secondary)]">
              {review.comment}
            </p>

            {/* Sub-ratings */}
            {(review.fabricRating || review.qualityRating || review.fitting) && (
              <div className="flex flex-wrap gap-2 pt-1">
                {review.fabricRating && (
                  <span className="px-2.5 py-1 rounded-sharp bg-[#D8E2EB]/45 font-mono text-[11px] text-[#134371]">
                    Fabric: <strong>{review.fabricRating}/5</strong>
                  </span>
                )}
                {review.qualityRating && (
                  <span className="px-2.5 py-1 rounded-sharp bg-[#D8E2EB]/45 font-mono text-[11px] text-[#134371]">
                    Quality: <strong>{review.qualityRating}/5</strong>
                  </span>
                )}
                {review.fitting && (
                  <span className="px-2.5 py-1 rounded-sharp bg-[#D8E2EB]/45 font-mono text-[11px] text-[#134371]">
                    Fit: <strong>{review.fitting}</strong>
                  </span>
                )}
              </div>
            )}

            {/* Uploaded Photos */}
            {review.images.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#134371] block">
                  Submitted Photos ({review.images.length})
                </span>
                <div className="flex flex-wrap gap-2.5">
                  {review.images.map((img, idx) => (
                    <button
                      key={img.id}
                      type="button"
                      onClick={() =>
                        onOpenLightbox(review.images, idx, review.productName)
                      }
                      aria-label={`Inspect photo ${idx + 1} of ${review.images.length}`}
                      className="w-20 h-20 rounded-sharp overflow-hidden border border-[var(--border-subtle)] hover:border-[#DB0D75] cursor-pointer"
                    >
                      <img
                        src={img.url}
                        alt={img.alt}
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {(review.rejectionReason || review.hideReason || review.internalNote) && (
              <div className="p-3 rounded-sharp bg-[#FFF1F5] border-l-4 border-[#DB0D75] space-y-1 text-[11px]">
                {review.rejectionReason && (
                  <p>
                    <strong className="text-[#DB0D75]">Rejection Reason:</strong>{' '}
                    {review.rejectionReason}
                  </p>
                )}
                {review.hideReason && (
                  <p>
                    <strong className="text-[#134371]">Hide Reason:</strong>{' '}
                    {review.hideReason}
                  </p>
                )}
                {review.internalNote && (
                  <p className="text-[var(--ink-secondary)]">
                    <strong>Internal Note:</strong> {review.internalNote}
                  </p>
                )}
              </div>
            )}
          </section>

          {/* Reported Review Section */}
          {review.reports.length > 0 && (
            <section
              data-testid="drawer-reports-section"
              className="p-4 rounded-arch border border-[#DB0D75]/45 bg-[#FFF8FB] space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase text-[#DB0D75]">
                  <AlertTriangle className="w-4 h-4" />
                  Customer Reports ({review.reportCount} open / {review.reports.length} total)
                </span>
                <span className="text-[10px] font-mono text-[var(--ink-muted)]">
                  Reports require review — never auto-rejected
                </span>
              </div>

              <div className="space-y-2">
                {review.reports.map((rep) => (
                  <div
                    key={rep.id}
                    className="p-3 rounded-sharp bg-white border border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[10px] font-bold uppercase text-[#134371]">
                          {rep.category}
                        </span>
                        <StatusBadge
                          label={rep.status.toUpperCase()}
                          tone={rep.status === 'open' ? 'fuchsia' : 'ice'}
                        />
                      </div>
                      <p className="text-xs text-[var(--ink-secondary)]">
                        {rep.reasonDetail}
                      </p>
                      <p className="font-mono text-[10px] text-[var(--ink-muted)]">
                        Reporter Ref: {rep.reportedByRef} • {rep.reportedAt}
                      </p>
                      {rep.dismissReason && (
                        <p className="text-[11px] text-[#134371]">
                          Dismissed: {rep.dismissReason}
                        </p>
                      )}
                    </div>

                    {canModerate && rep.status === 'open' && (
                      <button
                        type="button"
                        disabled={mutationBusy}
                        onClick={() =>
                          onRequestDialog({
                            mode: 'dismiss_report',
                            reviewId: review.id,
                            reportId: rep.id,
                            titleLabel: `Dismiss Report ${rep.id}`,
                          })
                        }
                        className="inline-flex items-center gap-1 px-3 py-1.5 border border-[#134371] text-[#134371] hover:bg-[#134371] hover:text-white font-mono text-[10px] font-semibold uppercase rounded-sharp cursor-pointer shrink-0"
                      >
                        <Flag className="w-3 h-3" /> Dismiss Report
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Moderation Action Toolbar (RBAC gated) */}
          <section className="p-4 rounded-arch bg-[#F8FAFC] border border-[var(--border-subtle)] space-y-3">
            <span className="eyebrow-label text-[#134371] font-semibold block">
              MODERATION CONTROLS
            </span>
            {!canModerate ? (
              <p className="text-[11px] text-[var(--ink-muted)] flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-[#DB0D75] shrink-0" />
                Read-only view for current role. Moderation actions require `reviews:moderate` (`OWNER`, `MANAGER`, or `CONTENT_STAFF`).
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {canPublishReview && (
                  <button
                    type="button"
                    disabled={mutationBusy}
                    onClick={() =>
                      onRequestDialog({
                        mode: 'approve',
                        reviewIds: [review.id],
                        titleLabel: `Approve & Publish ${review.id}`,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#134371] hover:bg-[#0e3459] text-white font-mono text-[11px] font-semibold uppercase rounded-sharp cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Approve &amp; Publish
                  </button>
                )}

                {review.moderationStatus !== 'rejected' && (
                  <button
                    type="button"
                    disabled={mutationBusy}
                    onClick={() =>
                      onRequestDialog({
                        mode: 'reject',
                        reviewIds: [review.id],
                        titleLabel: `Reject Review ${review.id}`,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#DB0D75] hover:bg-[#b50960] text-white font-mono text-[11px] font-semibold uppercase rounded-sharp cursor-pointer disabled:opacity-50"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" /> Reject Review
                  </button>
                )}

                {review.moderationStatus === 'published' && (
                  <button
                    type="button"
                    disabled={mutationBusy}
                    onClick={() =>
                      onRequestDialog({
                        mode: 'hide',
                        reviewId: review.id,
                        titleLabel: `Hide Published Review ${review.id}`,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#134371] text-[#134371] hover:bg-[#134371] hover:text-white font-mono text-[11px] font-semibold uppercase rounded-sharp cursor-pointer disabled:opacity-50"
                  >
                    <EyeOff className="w-3.5 h-3.5" /> Hide Review
                  </button>
                )}

                {review.moderationStatus === 'hidden' && (
                  <button
                    type="button"
                    disabled={mutationBusy}
                    onClick={() =>
                      onRequestDialog({
                        mode: 'restore',
                        reviewId: review.id,
                        titleLabel: `Restore Hidden Review ${review.id}`,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#134371] hover:bg-[#DB0D75] text-white font-mono text-[11px] font-semibold uppercase rounded-sharp cursor-pointer disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Restore Review
                  </button>
                )}
              </div>
            )}
          </section>

          {/* Official VIDEYA Response */}
          <section className="p-4 rounded-arch border border-[var(--border-subtle)] bg-white space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase text-[#134371]">
                <MessageSquare className="w-3.5 h-3.5 text-[#DB0D75]" />
                VIDEYA OFFICIAL RESPONSE
              </span>
              {review.officialResponse && !isEditingResponse && canRespond && (
                <div className="flex items-center gap-2">
                  {review.officialResponse.canEdit !== false && (
                    <button
                      type="button"
                      onClick={() => setIsEditingResponse(true)}
                      className="inline-flex items-center gap-1 text-[10px] font-mono uppercase text-[#134371] hover:text-[#DB0D75] cursor-pointer"
                    >
                      <Edit3 className="w-3 h-3" /> Edit
                    </button>
                  )}
                  {review.officialResponse.canDelete !== false && (
                    <button
                      type="button"
                      disabled={mutationBusy}
                      onClick={() => {
                        const ok = window.confirm(
                          'Remove the official VIDEYA response from this review?'
                        );
                        if (!ok) return;
                        void onDeleteResponse(
                          review.officialResponse!.id,
                          review.id
                        );
                      }}
                      className="inline-flex items-center gap-1 text-[10px] font-mono uppercase text-[#DB0D75] cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" /> Remove
                    </button>
                  )}
                </div>
              )}
            </div>

            {review.officialResponse && !isEditingResponse ? (
              <div
                data-testid="official-response-card"
                className="p-3.5 rounded-sharp bg-[#EDF3F8] border-l-4 border-[#134371] space-y-1.5"
              >
                <div className="flex items-center justify-between text-[10px] font-mono text-[#134371]">
                  <span className="inline-flex items-center gap-1 font-bold uppercase">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#DB0D75]" />
                    VIDEYA OFFICIAL RESPONSE • {review.officialResponse.authorName}
                  </span>
                  <span>{formatReviewIstDate(review.officialResponse.createdAt)}</span>
                </div>
                <p className="text-xs text-[#134371] leading-relaxed">
                  {review.officialResponse.message}
                </p>
              </div>
            ) : !canRespond ? (
              <p className="text-[11px] text-[var(--ink-muted)]">
                Current role cannot post or edit official public responses.
              </p>
            ) : review.moderationStatus !== 'published' ? (
              <p className="text-[11px] text-[var(--ink-muted)]">
                Approve &amp; publish this review before attaching a public `VIDEYA OFFICIAL RESPONSE`.
              </p>
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-[11px] font-mono text-[var(--ink-muted)]">
                  <span>Stored separately from customer reviews</span>
                  <span>
                    {responseText.length}/{RESPONSE_MAX_CHARS}
                  </span>
                </div>

                {previewResponse ? (
                  <div
                    data-testid="official-response-preview"
                    className="p-3.5 rounded-sharp bg-[#EDF3F8] border-l-4 border-[#134371] space-y-1"
                  >
                    <span className="font-mono text-[10px] font-bold uppercase text-[#134371] block">
                      VIDEYA OFFICIAL RESPONSE (PREVIEW)
                    </span>
                    <p className="text-xs text-[#134371]">{responseText.trim()}</p>
                  </div>
                ) : (
                  <textarea
                    rows={3}
                    maxLength={RESPONSE_MAX_CHARS}
                    value={responseText}
                    onChange={(e) => {
                      setResponseText(e.target.value);
                      if (responseError) setResponseError(null);
                    }}
                    placeholder="Write an official atelier response visible publicly beneath this published review..."
                    className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp text-xs focus:outline-none focus:border-[#DB0D75]"
                  />
                )}

                {responseError && (
                  <p role="alert" className="text-[11px] text-[#DB0D75]">
                    {responseError}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewResponse((p) => !p)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 border border-[var(--border-strong)] text-[#134371] font-mono text-[10px] uppercase rounded-sharp cursor-pointer"
                  >
                    <Eye className="w-3 h-3" />
                    {previewResponse ? 'Edit Draft' : 'Preview Response'}
                  </button>
                  <div className="flex items-center gap-2">
                    {review.officialResponse && (
                      <button
                        type="button"
                        onClick={() => setIsEditingResponse(false)}
                        className="px-3 py-1.5 text-[10px] font-mono uppercase text-[var(--ink-muted)] cursor-pointer"
                      >
                        Cancel
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={mutationBusy}
                      onClick={() => void handleSaveResponse()}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-[#134371] hover:bg-[#DB0D75] text-white font-mono text-[10px] font-semibold uppercase rounded-sharp cursor-pointer disabled:opacity-50"
                    >
                      {mutationBusy && <Loader2 className="w-3 h-3 animate-spin" />}
                      Publish Official Response
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Moderation History Audit Trail */}
          {canViewHistory && (
            <section className="p-4 rounded-arch bg-[#F8FAFC] border border-[var(--border-subtle)] space-y-2.5">
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase text-[#134371]">
                <History className="w-3.5 h-3.5 text-[#DB0D75]" />
                Immutable Moderation Audit History
              </span>
              {review.moderationHistory.length === 0 ? (
                <p className="text-[11px] text-[var(--ink-muted)]">
                  No moderation transitions logged yet.
                </p>
              ) : (
                <ol className="space-y-2">
                  {review.moderationHistory.map((ev) => (
                    <li
                      key={ev.id}
                      className="p-2.5 rounded-sharp bg-white border border-[var(--border-subtle)] text-[11px] space-y-0.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-bold uppercase text-[#134371]">
                          {ev.action.replace(/_/g, ' ')} ({ev.previousStatus} → {ev.nextStatus})
                        </span>
                        <span className="font-mono text-[10px] text-[var(--ink-muted)]">
                          {ev.timestampIst}
                        </span>
                      </div>
                      <p className="text-[var(--ink-secondary)]">
                        Actor: <strong>{ev.actorName}</strong> ({ev.actorRole})
                        {ev.reason ? ` • Reason: ${ev.reason}` : ''}
                      </p>
                      {ev.internalNote && (
                        <p className="text-[10px] text-[var(--ink-muted)]">
                          Note: {ev.internalNote}
                        </p>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </section>
          )}
        </div>
      </aside>
    </div>
  );
}
