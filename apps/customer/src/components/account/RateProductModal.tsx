import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Eye,
  Loader2,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type { FittingFeedback, OrderLineItem } from '../../types/account';
import type {
  CustomerReviewHistoryItem,
  ReviewSubmissionResult,
} from '../../types/reviews';
import {
  getReviewImagesUploadConfig,
  submitProductReview,
  uploadReviewImageWithSignedUrl,
  validateReviewImageFiles,
} from '../../services/reviewsService';
import { CloudinaryImage } from '@/components/common/CloudinaryImage';
import {
  InteractiveStarInput,
  StarDisplay,
  formatReviewDateIST,
  getModerationBadgeStyle,
} from '../reviews/ReviewStars';

const REVIEW_TITLE_MAX_CHARS = 100;
const REVIEW_COMMENT_MIN_CHARS = 15;
const REVIEW_COMMENT_MAX_CHARS = 1000;

interface ImagePreviewEntry {
  id: string;
  file: File;
  objectUrl: string;
}

interface RateProductModalProps {
  orderId: string;
  orderNumber: string;
  item: OrderLineItem;
  onClose: () => void;
  /** Optional existing review to inspect in read-only mode (prevents duplicate submission). */
  existingReview?: CustomerReviewHistoryItem | null;
  onSubmitted?: (result: ReviewSubmissionResult) => void;
}

export const RateProductModal: React.FC<RateProductModalProps> = ({
  orderId,
  orderNumber,
  item,
  onClose,
  existingReview = null,
  onSubmitted,
}) => {
  const modalTitleId = useId();
  const uploadConfig = useMemo(() => getReviewImagesUploadConfig(), []);

  const [rating, setRating] = useState<number>(existingReview?.rating ?? 0);
  const [fabricRating, setFabricRating] = useState<number>(
    existingReview?.fabricRating ?? 0
  );
  const [qualityRating, setQualityRating] = useState<number>(
    existingReview?.qualityRating ?? 0
  );
  const [fitting, setFitting] = useState<FittingFeedback | ''>(
    existingReview?.fitting ?? ''
  );
  const [title, setTitle] = useState<string>(existingReview?.title ?? '');
  const [comment, setComment] = useState<string>(existingReview?.comment ?? '');
  const [imageEntries, setImageEntries] = useState<ImagePreviewEntry[]>([]);
  const [imageErrors, setImageErrors] = useState<string[]>([]);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [retryingMedia, setRetryingMedia] = useState(false);
  const [submissionResult, setSubmissionResult] =
    useState<ReviewSubmissionResult | null>(null);

  const isReadOnly = Boolean(existingReview);
  const imageEntriesRef = useRef<ImagePreviewEntry[]>([]);

  useEffect(() => {
    imageEntriesRef.current = imageEntries;
  }, [imageEntries]);

  // Revoke remaining preview object URLs strictly on modal unmount (avoid revoking active previews when adding/removing photos).
  useEffect(() => {
    return () => {
      imageEntriesRef.current.forEach((entry) => URL.revokeObjectURL(entry.objectUrl));
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, isSubmitting]);

  const handleImagePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;

    const { validFiles, errors } = validateReviewImageFiles(
      files,
      imageEntries.length,
      uploadConfig
    );

    setImageErrors(errors);
    if (validFiles.length > 0) {
      const nextEntries: ImagePreviewEntry[] = validFiles.map((file, idx) => ({
        id: `${file.name}-${file.size}-${Date.now()}-${idx}`,
        file,
        objectUrl: URL.createObjectURL(file),
      }));
      setImageEntries((prev) => [...prev, ...nextEntries]);
    }
  };

  const handleRemoveImage = (id: string) => {
    setImageEntries((prev) => {
      const target = prev.find((entry) => entry.id === id);
      if (target) URL.revokeObjectURL(target.objectUrl);
      return prev.filter((entry) => entry.id !== id);
    });
    setImageErrors([]);
  };

  const trimmedComment = comment.trim();
  const commentCharCount = comment.length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly || isSubmitting || submissionResult?.submitted) return;

    setValidationError(null);

    if (rating < 1 || rating > 5) {
      setValidationError('Please select an overall star rating (1 to 5 stars).');
      return;
    }

    if (title.trim().length > REVIEW_TITLE_MAX_CHARS) {
      setValidationError(
        `Review title must be ${REVIEW_TITLE_MAX_CHARS} characters or fewer.`
      );
      return;
    }

    if (!trimmedComment) {
      setValidationError('Please write a review before submitting.');
      return;
    }

    if (trimmedComment.length < REVIEW_COMMENT_MIN_CHARS) {
      setValidationError(
        `Written review must contain at least ${REVIEW_COMMENT_MIN_CHARS} non-space characters.`
      );
      return;
    }

    if (comment.length > REVIEW_COMMENT_MAX_CHARS) {
      setValidationError(
        `Written review cannot exceed ${REVIEW_COMMENT_MAX_CHARS} characters.`
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await submitProductReview({
        orderId,
        orderItemId: item.id,
        productId: item.productId,
        rating,
        fabricRating: fabricRating > 0 ? fabricRating : undefined,
        qualityRating: qualityRating > 0 ? qualityRating : undefined,
        fitting: fitting || undefined,
        title: title.trim() || undefined,
        comment: trimmedComment,
        imageFiles: imageEntries.map((entry) => entry.file),
      });

      setSubmissionResult(result);
      onSubmitted?.(result);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#134371]/45 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby={modalTitleId}
      data-testid="rate-product-modal"
    >
      <div className="bg-[var(--color-white)] border border-[var(--border-subtle)] rounded-arch w-full max-w-xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-subtle)] bg-[#F7FAFC] shrink-0">
          <div>
            <p className="text-[10px] font-mono uppercase tracking-[0.2em] text-[var(--color-deep-blue)]">
              Order {orderNumber} • Item Ref {item.id}
            </p>
            <h3
              id={modalTitleId}
              className="text-base font-medium font-['Space_Grotesk'] text-[var(--text-primary)] mt-0.5 flex items-center gap-2"
            >
              {isReadOnly ? (
                <>
                  <Eye size={16} className="text-[var(--color-deep-blue)]" />
                  Submitted Product Review
                </>
              ) : (
                'Rate & Review Garment'
              )}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close review modal"
            className="w-8 h-8 rounded-full border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] cursor-pointer disabled:opacity-50"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        {isReadOnly && existingReview ? (
          <div className="p-6 overflow-y-auto space-y-5">
            <div className="flex items-center gap-3 p-3.5 bg-[#F8FAFC] border border-[var(--border-subtle)] rounded-arch">
              <div className="w-12 h-14 rounded-sharp overflow-hidden bg-[var(--bg-muted)] shrink-0">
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
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                  {item.title}
                </p>
                <p className="text-xs text-[var(--text-secondary)]">
                  Size {item.size} • {item.colorName}
                </p>
              </div>
              <span
                className={`px-2.5 py-1 text-[10px] font-mono uppercase tracking-wider border rounded-sharp shrink-0 ${getModerationBadgeStyle(
                  existingReview.moderationStatus
                )}`}
              >
                {existingReview.moderationStatus}
              </span>
            </div>

            <div className="space-y-3 p-4 border border-[var(--border-subtle)] rounded-arch bg-[var(--color-white)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <StarDisplay rating={existingReview.rating} size={16} />
                  <span className="text-xs font-mono font-semibold text-[var(--color-deep-blue)]">
                    {existingReview.rating}/5
                  </span>
                </div>
                <span className="text-[11px] font-mono text-[var(--text-muted)]">
                  Submitted {formatReviewDateIST(existingReview.createdAt)}
                </span>
              </div>

              {existingReview.title && (
                <p className="text-sm font-medium text-[var(--text-primary)]">
                  {existingReview.title}
                </p>
              )}

              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                {existingReview.comment}
              </p>

              {(existingReview.fabricRating ||
                existingReview.qualityRating ||
                existingReview.fitting) && (
                <div className="flex flex-wrap gap-2 pt-1 text-[11px] font-mono text-[var(--text-secondary)]">
                  {existingReview.fabricRating && (
                    <span className="px-2 py-0.5 rounded-sharp bg-[#F8FAFC] border border-[var(--border-subtle)]">
                      Fabric: {existingReview.fabricRating}/5
                    </span>
                  )}
                  {existingReview.qualityRating && (
                    <span className="px-2 py-0.5 rounded-sharp bg-[#F8FAFC] border border-[var(--border-subtle)]">
                      Quality: {existingReview.qualityRating}/5
                    </span>
                  )}
                  {existingReview.fitting && (
                    <span className="px-2 py-0.5 rounded-sharp bg-[#F8FAFC] border border-[var(--border-subtle)]">
                      Fit: {existingReview.fitting}
                    </span>
                  )}
                </div>
              )}

              {existingReview.images.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-2">
                  {existingReview.images.map((img) => (
                    <img
                      key={img.id}
                      src={img.url}
                      alt={img.alt || item.title}
                      className="w-16 h-16 object-cover rounded-sharp border border-[var(--border-subtle)]"
                    />
                  ))}
                </div>
              )}
            </div>

            {existingReview.isDevFixture && (
              <p className="text-[11px] font-mono text-[var(--color-deep-blue)] bg-[#EDF3F8] border border-[var(--border-subtle)] rounded-sharp px-3 py-2">
                DEVELOPMENT PREVIEW DATA: Duplicate review submission is disabled for already-reviewed order items.
              </p>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2.5 rounded-sharp bg-[var(--color-deep-blue)] text-white text-xs font-mono uppercase tracking-[0.16em] cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        ) : submissionResult ? (
          <div className="p-6 space-y-4 overflow-y-auto" data-testid="review-submission-outcome">
            <div className="flex items-start gap-3">
              {submissionResult.submitted ? (
                <CheckCircle2
                  size={22}
                  className="text-[#166534] shrink-0 mt-0.5"
                />
              ) : (
                <AlertCircle
                  size={22}
                  className="text-[var(--color-fuchsia)] shrink-0 mt-0.5"
                />
              )}
              <div className="space-y-1.5">
                <h4 className="text-sm font-medium text-[var(--text-primary)]">
                  {submissionResult.submitted
                    ? 'Review Received for Moderation'
                    : 'Review Submission Not Saved Yet'}
                </h4>
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  {submissionResult.statusMessage}
                </p>
                {submissionResult.submitted ? (
                  <p className="text-[11px] font-mono text-[#166534] bg-[#DCFCE7] border border-[#BBF7D0] rounded-sharp px-2.5 py-1.5 inline-flex items-center gap-1.5">
                    <ShieldCheck size={13} />
                    Status: {submissionResult.moderationNote || 'Submitted'} • Pending moderation before public display
                  </p>
                ) : (
                  <p className="text-[11px] font-mono text-[var(--text-muted)]">
                    Frontend validation, order-item binding ({item.id}), and signed Cloudinary uploads use{' '}
                    <code>POST /api/v1/customer/reviews</code>.
                  </p>
                )}

                {submissionResult.submitted &&
                  submissionResult.review?.id &&
                  submissionResult.failedUploadFiles &&
                  submissionResult.failedUploadFiles.length > 0 && (
                    <div className="pt-2 space-y-2">
                      <p className="text-[11px] text-[var(--color-fuchsia)] font-medium">
                        {submissionResult.failedUploadFiles.length} image upload(s) need retry:{' '}
                        {submissionResult.failedUploadFiles.join(', ')}
                      </p>
                      <button
                        type="button"
                        disabled={retryingMedia}
                        onClick={async () => {
                          const targetReviewId = submissionResult.review?.id;
                          if (!targetReviewId) return;
                          const failedNames = new Set(submissionResult.failedUploadFiles ?? []);
                          const filesToRetry = imageEntries
                            .map((entry) => entry.file)
                            .filter((file) => failedNames.has(file.name));
                          if (filesToRetry.length === 0) return;

                          setRetryingMedia(true);
                          const stillFailed: string[] = [];
                          let newlyUploaded = 0;
                          for (const f of filesToRetry) {
                            try {
                              await uploadReviewImageWithSignedUrl(targetReviewId, f);
                              newlyUploaded += 1;
                            } catch {
                              stillFailed.push(f.name);
                            }
                          }
                          setSubmissionResult((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  failedUploadFiles: stillFailed,
                                  uploadedMediaCount:
                                    (prev.uploadedMediaCount ?? 0) + newlyUploaded,
                                  statusMessage:
                                    stillFailed.length === 0
                                      ? 'Your review and all garment photos were uploaded cleanly.'
                                      : `Uploaded ${newlyUploaded} photo(s); remaining failed: ${stillFailed.join(', ')}`,
                                }
                              : prev
                          );
                          setRetryingMedia(false);
                        }}
                        className="px-3.5 py-2 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] disabled:opacity-60 text-white font-mono text-[10px] font-semibold uppercase tracking-[0.12em] rounded-sharp cursor-pointer transition-colors"
                      >
                        {retryingMedia ? 'Retrying Photo Upload...' : 'Retry Failed Photo Upload'}
                      </button>
                    </div>
                  )}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              {!submissionResult.submitted && (
                <button
                  type="button"
                  onClick={() => setSubmissionResult(null)}
                  className="px-4 py-2 rounded-sharp border border-[var(--border-subtle)] text-xs font-mono uppercase tracking-wider text-[var(--text-primary)] hover:bg-[var(--bg-muted)] cursor-pointer"
                >
                  Edit Review
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2.5 rounded-sharp bg-[var(--color-deep-blue)] text-white text-xs font-mono uppercase tracking-[0.16em] cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-5 overflow-y-auto">
            {/* Garment Summary */}
            <div className="flex items-center gap-3 p-3 bg-[#F8FAFC] border border-[var(--border-subtle)] rounded-arch">
              <div className="w-12 h-14 rounded-sharp overflow-hidden bg-[var(--bg-muted)] shrink-0">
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
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                  {item.title}
                </p>
                <p className="text-xs text-[var(--text-secondary)]">
                  Size {item.size} • {item.colorName}
                </p>
              </div>
            </div>

            {/* Overall Star Rating */}
            <InteractiveStarInput
              idPrefix="overall-star"
              label="Overall Rating"
              value={rating}
              required
              onChange={(val) => {
                setRating(val);
                if (validationError) setValidationError(null);
              }}
              size={22}
            />

            {/* Optional Sub-Ratings */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <InteractiveStarInput
                idPrefix="fabric-star"
                label="Fabric Feel (Optional)"
                value={fabricRating}
                onChange={setFabricRating}
                size={17}
              />
              <InteractiveStarInput
                idPrefix="quality-star"
                label="Stitching & Quality (Optional)"
                value={qualityRating}
                onChange={setQualityRating}
                size={17}
              />
            </div>

            {/* Optional Fitting Feedback */}
            <div>
              <span className="block text-[11px] font-mono uppercase tracking-[0.14em] text-[var(--text-secondary)] mb-2">
                Sizing & Fit Experience (Optional)
              </span>
              <div className="grid grid-cols-3 gap-2">
                {(['Runs Small', 'True to Fit', 'Runs Large'] as FittingFeedback[]).map(
                  (option) => {
                    const selected = fitting === option;
                    return (
                      <button
                        key={option}
                        type="button"
                        onClick={() => setFitting(selected ? '' : option)}
                        aria-pressed={selected}
                        className={`py-2 px-2.5 text-xs border rounded-sharp transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[var(--color-deep-blue)] text-white border-[var(--color-deep-blue)]'
                            : 'bg-white text-[var(--text-secondary)] border-[var(--border-subtle)] hover:border-[var(--color-deep-blue)]'
                        }`}
                      >
                        {option}
                      </button>
                    );
                  }
                )}
              </div>
            </div>

            {/* Optional Review Title */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="review-title-input"
                  className="block text-[11px] font-mono uppercase tracking-[0.14em] text-[var(--text-secondary)]"
                >
                  Review Title (Optional)
                </label>
                <span className="text-[11px] font-mono text-[var(--text-muted)]">
                  {title.length}/{REVIEW_TITLE_MAX_CHARS}
                </span>
              </div>
              <input
                id="review-title-input"
                type="text"
                maxLength={REVIEW_TITLE_MAX_CHARS}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Summarize warmth, silhouette, or tailoring"
                className="w-full px-3 py-2 text-xs bg-white border border-[var(--border-subtle)] rounded-sharp text-[var(--text-primary)] focus:outline-none focus:border-[var(--color-deep-blue)]"
              />
            </div>

            {/* Required Written Review */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="review-comment-input"
                  className="block text-[11px] font-mono uppercase tracking-[0.14em] text-[var(--text-secondary)]"
                >
                  Written Review <span className="text-[var(--color-fuchsia)]">*</span>
                </label>
                <span
                  className={`text-[11px] font-mono ${
                    trimmedComment.length > 0 &&
                    trimmedComment.length < REVIEW_COMMENT_MIN_CHARS
                      ? 'text-[var(--color-fuchsia)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  {commentCharCount}/{REVIEW_COMMENT_MAX_CHARS} (min{' '}
                  {REVIEW_COMMENT_MIN_CHARS} chars)
                </span>
              </div>
              <textarea
                id="review-comment-input"
                rows={4}
                maxLength={REVIEW_COMMENT_MAX_CHARS}
                value={comment}
                onChange={(e) => {
                  setComment(e.target.value);
                  if (validationError) setValidationError(null);
                }}
                placeholder="Share garment drape, insulation performance, and sizing experience..."
                className="w-full px-3 py-2 text-xs bg-white border border-[var(--border-subtle)] rounded-sharp text-[var(--text-primary)] focus:outline-none focus:border-[var(--color-deep-blue)]"
              />
            </div>

            {/* Multi-Image Picker with MIME/Size validation & previews */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-[var(--text-secondary)]">
                  Add Garment Photos ({imageEntries.length}/{uploadConfig.maxImages})
                </span>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sharp border border-[var(--border-subtle)] text-xs text-[var(--color-deep-blue)] hover:bg-[var(--bg-muted)] cursor-pointer transition-colors">
                  <Camera size={14} />
                  <span>Select Photos</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    onChange={handleImagePick}
                    disabled={imageEntries.length >= uploadConfig.maxImages}
                    className="sr-only"
                  />
                </label>
              </div>
              <p className="text-[11px] text-[var(--text-muted)]">
                Accepted: {uploadConfig.acceptedExtensionsLabel}. Images upload via signed backend intent upon moderation submission.
              </p>

              {imageErrors.length > 0 && (
                <div
                  role="alert"
                  className="p-2.5 rounded-sharp bg-[#FFF1F5] border border-[var(--color-fuchsia)]/30 text-[11px] text-[#9D174D] space-y-0.5"
                >
                  {imageErrors.map((errMsg, index) => (
                    <p key={index}>{errMsg}</p>
                  ))}
                </div>
              )}

              {imageEntries.length > 0 && (
                <div className="flex flex-wrap gap-2.5 pt-1">
                  {imageEntries.map((entry) => (
                    <div
                      key={entry.id}
                      className="relative w-16 h-16 rounded-sharp border border-[var(--border-subtle)] overflow-hidden bg-[#F8FAFC] group"
                    >
                      <img
                        src={entry.objectUrl}
                        alt={entry.file.name}
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveImage(entry.id)}
                        aria-label={`Remove ${entry.file.name}`}
                        className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/70 text-white flex items-center justify-center hover:bg-[var(--color-fuchsia)] cursor-pointer"
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {validationError && (
              <div
                role="alert"
                className="flex items-start gap-2 p-2.5 rounded-sharp bg-[#FFF1F5] border border-[var(--color-fuchsia)]/35 text-xs text-[var(--color-fuchsia)]"
              >
                <AlertCircle size={15} className="shrink-0 mt-0.5" />
                <span>{validationError}</span>
              </div>
            )}

            <div className="flex items-center justify-between gap-3 pt-2 border-t border-[var(--border-subtle)]">
              <span className="text-[11px] text-[var(--text-muted)]">
                Verified Purchase status is assigned strictly by backend order verification.
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isSubmitting}
                  className="px-4 py-2.5 text-xs font-mono uppercase tracking-wider text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-sharp bg-[var(--color-deep-blue)] hover:bg-[#0e3459] text-white text-xs font-mono uppercase tracking-[0.16em] disabled:opacity-60 cursor-pointer"
                >
                  {isSubmitting && <Loader2 size={14} className="animate-spin" />}
                  {isSubmitting ? 'Submitting...' : 'Submit Review'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
