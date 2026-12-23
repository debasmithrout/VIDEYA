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
  ConfirmationDialog,
  InlineFeedback,
  MediaThumb,
  ModalPortal,
} from '@/components/common/CommercePrimitives';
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
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  useEffect(() => {
    setResponseText(review.officialResponse?.message ?? '');
    setIsEditingResponse(!review.officialResponse);
    setPreviewResponse(false);
    setResponseError(null);
    setConfirmDeleteOpen(false);
  }, [review]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !confirmDeleteOpen) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirmDeleteOpen, onClose]);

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
    <ModalPortal>
      <div
        className="fixed inset-0 z-50 bg-[#101820]/55 backdrop-blur-[2px] flex justify-end"
        role="dialog"
        aria-modal="true"
        aria-label={`Review details ${review.id}`}
        data-testid="review-details-drawer"
        onClick={onClose}
      >
        <aside
          className="bg-white w-full max-w-2xl h-full overflow-y-auto border-l border-[#E2E8F0] shadow-2xl flex flex-col"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Sticky Light Header */}
          <div className="sticky top-0 z-10 px-6 py-4 bg-white/95 backdrop-blur-xs border-b border-[#E2E8F0] flex items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[#0A84FF]">
                  Review {review.id}
                </span>
                <ReviewModerationBadge status={review.moderationStatus} />
                {review.isDevFixture && (
                  <StatusBadge label="DEV FIXTURE" tone="neutral" />
                )}
              </div>
              <h2 className="text-lg font-bold text-[#111827] mt-1 leading-tight">
                {review.title || 'Customer Garment Review'}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close review details"
              className="p-2 rounded-[8px] border border-[#E2E8F0] text-[#64748B] hover:text-[#111827] hover:bg-[#F8FAFC] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Body */}
          <div className="p-6 space-y-5 text-xs flex-1">
            {/* Customer & Order + Product Two-Column Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <section className="p-4 rounded-[10px] bg-[#F8FAFC] border border-[#E2E8F0] space-y-2">
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#0A84FF] block">
                  Customer &amp; Order Reference
                </span>
                <p className="text-sm font-bold text-[#111827]">
                  {review.customerDisplayName}
                </p>
                <p className="font-mono text-[11px] text-[#64748B]">
                  ID: {review.customerId}
                </p>
                {review.customerEmail && (
                  <p
                    data-testid="drawer-customer-email"
                    className="font-mono text-[11px] text-[#111827]"
                  >
                    Email: {review.customerEmail}{' '}
                    {!canViewPii && (
                      <span className="text-[10px] text-[#64748B]">(Masked)</span>
                    )}
                  </p>
                )}
                {review.orderNumber ? (
                  <div className="pt-1 flex flex-wrap items-center gap-2">
                    <Link
                      to={`/orders?q=${encodeURIComponent(review.orderNumber)}`}
                      className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-[#0A84FF] hover:underline"
                    >
                      Order #{review.orderNumber} <ExternalLink className="w-3 h-3" />
                    </Link>
                    {review.purchaseDateIst && (
                      <span className="text-[11px] text-[#64748B]">
                        ({review.purchaseDateIst})
                      </span>
                    )}
                  </div>
                ) : (
                  <p className="text-[11px] text-[#64748B]">No linked order record</p>
                )}
                {review.deliveryStatus && (
                  <p className="font-mono text-[10px] uppercase text-[#64748B]">
                    Delivery Status: <strong>{review.deliveryStatus.replace(/_/g, ' ')}</strong>
                  </p>
                )}
              </section>

              <section className="p-4 rounded-[10px] bg-[#F8FAFC] border border-[#E2E8F0] flex gap-3 items-start">
                <MediaThumb
                  src={review.productImageUrl}
                  alt={review.productName}
                  fallbackCode={review.productSku}
                  sizeClass="w-16 h-20"
                />
                <div className="min-w-0 space-y-1">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#0A84FF] block">
                    Product Details
                  </span>
                  <p className="text-sm font-bold text-[#111827] truncate">
                    {review.productName}
                  </p>
                  <p className="font-mono text-[11px] text-[#64748B]">
                    SKU: {review.productSku} • {review.productId}
                  </p>
                  <p className="text-[11px] text-[#475569] capitalize">
                    Category: {review.productCategory}
                    {review.purchasedSize ? ` • Size ${review.purchasedSize}` : ''}
                    {review.purchasedVariant ? ` • ${review.purchasedVariant}` : ''}
                  </p>
                  <Link
                    to={`/products?q=${encodeURIComponent(review.productSku)}`}
                    className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-[#0A84FF] hover:underline pt-0.5"
                  >
                    Open in Products <ExternalLink className="w-3 h-3" />
                  </Link>
                </div>
              </section>
            </div>

            {/* Review Ratings & Body */}
            <section className="p-5 rounded-[10px] border border-[#E2E8F0] bg-white space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
                <div className="flex flex-wrap items-center gap-2.5">
                  <ReviewStarMeter rating={review.rating} size={16} />
                  <span className="font-mono font-bold text-sm text-[#111827]">
                    {review.rating} / 5
                  </span>
                  {review.verifiedPurchase === true ? (
                    <StatusBadge label="VERIFIED PURCHASE" tone="success" />
                  ) : (
                    <StatusBadge label="UNVERIFIED" tone="neutral" />
                  )}
                </div>
                <span className="font-mono text-[11px] text-[#64748B]">
                  Submitted: {formatReviewIstDate(review.submittedAt)}
                </span>
              </div>

              {review.title && (
                <h3 className="text-sm font-bold text-[#111827]">{review.title}</h3>
              )}

              <p className="text-xs sm:text-[13px] leading-relaxed text-[#475569]">
                {review.comment}
              </p>

              {(review.fabricRating || review.qualityRating || review.fitting) && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {review.fabricRating && (
                    <span className="px-2.5 py-1 rounded-[6px] bg-[#F1F5F9] font-mono text-[11px] text-[#111827]">
                      Fabric: <strong>{review.fabricRating}/5</strong>
                    </span>
                  )}
                  {review.qualityRating && (
                    <span className="px-2.5 py-1 rounded-[6px] bg-[#F1F5F9] font-mono text-[11px] text-[#111827]">
                      Quality: <strong>{review.qualityRating}/5</strong>
                    </span>
                  )}
                  {review.fitting && (
                    <span className="px-2.5 py-1 rounded-[6px] bg-[#F1F5F9] font-mono text-[11px] text-[#111827]">
                      Fit: <strong>{review.fitting}</strong>
                    </span>
                  )}
                </div>
              )}

              {review.images.length > 0 && (
                <div className="space-y-2 pt-3 border-t border-[#E2E8F0]">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#64748B] block">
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
                        className="w-20 h-20 rounded-[8px] overflow-hidden border border-[#E2E8F0] hover:border-[#0A84FF] cursor-pointer"
                      >
                        <MediaThumb
                          src={img.url}
                          alt={img.alt}
                          sizeClass="w-full h-full"
                        />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {(review.rejectionReason || review.hideReason || review.internalNote) && (
                <div className="p-3 rounded-[8px] bg-[#FEF2F2] border border-[#FECACA] space-y-1 text-[11px]">
                  {review.rejectionReason && (
                    <p>
                      <strong className="text-[#DC2626]">Rejection Reason:</strong>{' '}
                      {review.rejectionReason}
                    </p>
                  )}
                  {review.hideReason && (
                    <p>
                      <strong className="text-[#111827]">Hide Reason:</strong>{' '}
                      {review.hideReason}
                    </p>
                  )}
                  {review.internalNote && (
                    <p className="text-[#475569]">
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
                className="p-4 rounded-[10px] border border-[#FECACA] bg-[#FEF2F2]/60 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase text-[#DC2626]">
                    <AlertTriangle className="w-4 h-4" />
                    Customer Reports ({review.reportCount} open / {review.reports.length} total)
                  </span>
                  <span className="text-[10px] font-mono text-[#64748B]">
                    Manual moderation required
                  </span>
                </div>

                <div className="space-y-2">
                  {review.reports.map((rep) => (
                    <div
                      key={rep.id}
                      className="p-3 rounded-[8px] bg-white border border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[10px] font-bold uppercase text-[#111827]">
                            {rep.category}
                          </span>
                          <StatusBadge
                            label={rep.status.toUpperCase()}
                            tone={rep.status === 'open' ? 'error' : 'neutral'}
                          />
                        </div>
                        <p className="text-xs text-[#475569]">{rep.reasonDetail}</p>
                        <p className="font-mono text-[10px] text-[#64748B]">
                          Reporter Ref: {rep.reportedByRef} • {rep.reportedAt}
                        </p>
                        {rep.dismissReason && (
                          <p className="text-[11px] text-[#111827]">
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
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[8px] border border-[#E2E8F0] bg-white hover:border-[#0A84FF] hover:text-[#0A84FF] text-xs font-semibold cursor-pointer shrink-0"
                        >
                          <Flag className="w-3 h-3" /> Dismiss Report
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Moderation Action Toolbar */}
            <section className="p-4 rounded-[10px] bg-[#F8FAFC] border border-[#E2E8F0] space-y-3">
              <span className="font-mono text-[10px] font-bold uppercase text-[#64748B] block">
                Moderation Controls
              </span>
              {!canModerate ? (
                <p className="text-[11px] text-[#64748B] flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 text-[#DC2626] shrink-0" />
                  Read-only view for current role. Moderation actions require <code>reviews:moderate</code> (<code>OWNER</code>, <code>MANAGER</code>, or <code>CONTENT_STAFF</code>).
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
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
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
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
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
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] border border-[#E2E8F0] bg-white hover:border-[#111827] text-[#111827] text-xs font-semibold cursor-pointer disabled:opacity-50"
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
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] bg-[#0A84FF] hover:bg-[#006FE0] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Restore Review
                    </button>
                  )}
                </div>
              )}
            </section>

            {/* Official VIDEYA Response */}
            <section className="p-4 rounded-[10px] border border-[#E2E8F0] bg-white space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase text-[#111827]">
                  <MessageSquare className="w-3.5 h-3.5 text-[#0A84FF]" />
                  VIDEYA OFFICIAL RESPONSE
                </span>
                {review.officialResponse && !isEditingResponse && canRespond && (
                  <div className="flex items-center gap-2">
                    {review.officialResponse.canEdit !== false && (
                      <button
                        type="button"
                        onClick={() => setIsEditingResponse(true)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#0A84FF] hover:underline cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3" /> Edit
                      </button>
                    )}
                    {review.officialResponse.canDelete !== false && (
                      <button
                        type="button"
                        disabled={mutationBusy}
                        onClick={() => setConfirmDeleteOpen(true)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#DC2626] hover:underline cursor-pointer"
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
                  className="p-3.5 rounded-[8px] bg-[#EFF6FF] border border-[#BFDBFE] space-y-1.5"
                >
                  <div className="flex items-center justify-between text-[10px] font-mono text-[#1D4ED8]">
                    <span className="inline-flex items-center gap-1 font-bold uppercase">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      VIDEYA OFFICIAL RESPONSE • {review.officialResponse.authorName}
                    </span>
                    <span>{formatReviewIstDate(review.officialResponse.createdAt)}</span>
                  </div>
                  <p className="text-xs text-[#111827] leading-relaxed">
                    {review.officialResponse.message}
                  </p>
                </div>
              ) : !canRespond ? (
                <p className="text-[11px] text-[#64748B]">
                  Current role cannot post or edit official public responses.
                </p>
              ) : review.moderationStatus !== 'published' ? (
                <p className="text-[11px] text-[#64748B]">
                  Approve &amp; publish this review before attaching a public VIDEYA Official Response.
                </p>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-[11px] font-mono text-[#64748B]">
                    <span>Stored separately from customer reviews</span>
                    <span>
                      {responseText.length}/{RESPONSE_MAX_CHARS}
                    </span>
                  </div>

                  {previewResponse ? (
                    <div
                      data-testid="official-response-preview"
                      className="p-3.5 rounded-[8px] bg-[#EFF6FF] border border-[#BFDBFE] space-y-1"
                    >
                      <span className="font-mono text-[10px] font-bold uppercase text-[#1D4ED8] block">
                        VIDEYA OFFICIAL RESPONSE (PREVIEW)
                      </span>
                      <p className="text-xs text-[#111827]">{responseText.trim()}</p>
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
                      className="w-full px-3 py-2 border border-[#CBD5E1] rounded-[8px] text-xs focus:outline-none focus:border-[#0A84FF]"
                    />
                  )}

                  {responseError && <InlineFeedback tone="error" message={responseError} />}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setPreviewResponse((p) => !p)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[8px] border border-[#E2E8F0] text-[#111827] text-xs font-medium cursor-pointer"
                    >
                      <Eye className="w-3 h-3" />
                      {previewResponse ? 'Edit Draft' : 'Preview Response'}
                    </button>
                    <div className="flex items-center gap-2">
                      {review.officialResponse && (
                        <button
                          type="button"
                          onClick={() => setIsEditingResponse(false)}
                          className="px-3 py-1.5 text-xs text-[#64748B] cursor-pointer"
                        >
                          Cancel
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={mutationBusy}
                        onClick={() => void handleSaveResponse()}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-[8px] bg-[#0A84FF] hover:bg-[#006FE0] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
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
              <section className="p-4 rounded-[10px] bg-[#F8FAFC] border border-[#E2E8F0] space-y-2.5">
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase text-[#111827]">
                  <History className="w-3.5 h-3.5 text-[#0A84FF]" />
                  Immutable Moderation Audit History
                </span>
                {review.moderationHistory.length === 0 ? (
                  <p className="text-[11px] text-[#64748B]">
                    No moderation transitions logged yet.
                  </p>
                ) : (
                  <ol className="space-y-2">
                    {review.moderationHistory.map((ev) => (
                      <li
                        key={ev.id}
                        className="p-2.5 rounded-[8px] bg-white border border-[#E2E8F0] text-[11px] space-y-0.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono font-bold uppercase text-[#111827]">
                            {ev.action.replace(/_/g, ' ')} ({ev.previousStatus} → {ev.nextStatus})
                          </span>
                          <span className="font-mono text-[10px] text-[#64748B]">
                            {ev.timestampIst}
                          </span>
                        </div>
                        <p className="text-[#475569]">
                          Actor: <strong>{ev.actorName}</strong> ({ev.actorRole})
                          {ev.reason ? ` • Reason: ${ev.reason}` : ''}
                        </p>
                        {ev.internalNote && (
                          <p className="text-[10px] text-[#64748B]">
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

        <ConfirmationDialog
          open={confirmDeleteOpen}
          title="Remove Official VIDEYA Response?"
          description="This removes the published official atelier reply from beneath this customer review."
          confirmLabel="Remove Response"
          tone="danger"
          busy={mutationBusy}
          onCancel={() => !mutationBusy && setConfirmDeleteOpen(false)}
          onConfirm={async () => {
            if (!review.officialResponse) return;
            await onDeleteResponse(review.officialResponse.id, review.id);
            setConfirmDeleteOpen(false);
          }}
        />
      </div>
    </ModalPortal>
  );
}
