import { ChangeEvent, FormEvent, useState } from 'react';
import { AlertCircle, CheckCircle2, ImagePlus, Loader2, ShieldCheck, Star, X } from 'lucide-react';
import { submitCustomerProductReview } from '@/services/customerOrdersService';
import { formatAccountServiceError } from '@/services/customerProfileService';
import type { FittingFeedback, OrderLineItem } from '@/types/account';

interface RateProductModalProps {
  orderId: string;
  orderNumber: string;
  item: OrderLineItem;
  onClose: () => void;
}

const FITTING_OPTIONS: FittingFeedback[] = ['Runs Small', 'True to Fit', 'Runs Large'];

function StarPicker({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--color-deep-blue)]">
        {label}
      </span>
      <div className="flex items-center gap-1" role="radiogroup" aria-label={label}>
        {[1, 2, 3, 4, 5].map((star) => (
          <button
            key={star}
            type="button"
            onClick={() => onChange(star)}
            aria-label={`${star} star${star > 1 ? 's' : ''}`}
            className="p-1 cursor-pointer transition-transform hover:scale-110"
          >
            <Star
              className={`w-4 h-4 ${
                star <= value
                  ? 'text-[var(--color-fuchsia)] fill-current'
                  : 'text-[var(--border-strong)]'
              }`}
            />
          </button>
        ))}
      </div>
    </div>
  );
}

export function RateProductModal({
  orderId,
  orderNumber,
  item,
  onClose,
}: RateProductModalProps) {
  const [rating, setRating] = useState(5);
  const [fabricRating, setFabricRating] = useState(5);
  const [qualityRating, setQualityRating] = useState(5);
  const [fitting, setFitting] = useState<FittingFeedback>('True to Fit');
  const [comment, setComment] = useState('');
  const [photoNames, setPhotoNames] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedMsg, setSubmittedMsg] = useState<string | null>(null);

  const handlePhotoSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    const validNames = files
      .filter((f) => ['image/jpeg', 'image/png', 'image/webp'].includes(f.type) && f.size <= 5 * 1024 * 1024)
      .slice(0, 4)
      .map((f) => f.name);
    setPhotoNames(validNames);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmittedMsg(null);

    if (!item.eligibleForReview) {
      setErrorMsg('Only verified delivered purchases are eligible for product reviews.');
      return;
    }
    if (comment.trim().length < 10) {
      setErrorMsg('Please write at least 10 characters sharing garment fit, fabric, and finish notes.');
      return;
    }

    setSubmitting(true);
    try {
      await submitCustomerProductReview({
        orderId,
        productId: item.productId,
        rating,
        fabricRating,
        qualityRating,
        fitting,
        comment: comment.trim(),
        photoNames,
      });
      setSubmittedMsg(
        'Review submitted cleanly to backend moderation queue. Verified Purchase status confirmed by server.'
      );
    } catch (err) {
      setErrorMsg(formatAccountServiceError(err, 'POST /api/v1/customer/reviews'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Rate ${item.title}`}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--color-deep-blue)]/65 backdrop-blur-xs"
    >
      <div className="w-full max-w-lg bg-white border border-[var(--border-strong)] rounded-arch overflow-hidden shadow-2xl max-h-[90vh] flex flex-col">
        <div className="px-5 py-4 bg-[var(--color-deep-blue)] text-white flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-[var(--color-fuchsia)] font-mono text-[9px] font-bold uppercase tracking-[0.14em] rounded-sharp">
              <ShieldCheck className="w-3 h-3" /> Verified Purchase · #{orderNumber}
            </div>
            <h2 className="font-editorial text-lg font-bold uppercase truncate mt-1.5">
              Rate {item.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close rating modal"
            className="p-1.5 text-[var(--color-ice-blue)] hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4 overflow-y-auto" noValidate>
          {errorMsg && (
            <div
              role="alert"
              className="p-3 bg-[var(--color-fuchsia)]/10 border-l-4 border-[var(--color-fuchsia)] text-xs text-[var(--color-deep-blue)] flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-[var(--color-fuchsia)] shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {submittedMsg && (
            <div
              role="status"
              className="p-3 bg-[var(--color-ice-blue)]/60 border-l-4 border-[var(--color-deep-blue)] text-xs text-[var(--color-deep-blue)] flex items-start gap-2"
            >
              <CheckCircle2 className="w-4 h-4 text-[var(--color-deep-blue)] shrink-0 mt-0.5" />
              <span>{submittedMsg}</span>
            </div>
          )}

          <div className="p-3.5 bg-[var(--color-ice-blue)]/35 border border-[var(--border-subtle)] rounded-arch space-y-2.5">
            <StarPicker label="Overall Rating" value={rating} onChange={setRating} />
            <StarPicker label="Fabric Quality" value={fabricRating} onChange={setFabricRating} />
            <StarPicker label="Product Quality" value={qualityRating} onChange={setQualityRating} />
          </div>

          <div className="space-y-1.5">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--color-deep-blue)]">
              Fitting Feedback (Size {item.size})
            </span>
            <div className="grid grid-cols-3 gap-2">
              {FITTING_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setFitting(opt)}
                  className={`py-2 px-2 font-mono text-[11px] uppercase border rounded-sharp transition-colors cursor-pointer ${
                    fitting === opt
                      ? 'bg-[var(--color-deep-blue)] border-[var(--color-deep-blue)] text-white font-semibold'
                      : 'bg-white border-[var(--border-strong)] text-[var(--color-deep-blue)] hover:border-[var(--color-fuchsia)]'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>

          <label className="block space-y-1.5">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--color-deep-blue)]">
              Written Review
            </span>
            <textarea
              rows={4}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Share silhouette fit, fabric drape, stitching quality, or sizing guidance..."
              className="w-full p-3 text-xs bg-white border border-[var(--border-strong)] rounded-arch text-[var(--color-deep-blue)] focus:outline-none focus:border-[var(--color-fuchsia)]"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--color-deep-blue)]">
              Optional Product Photos (JPG / PNG / WebP, max 5MB)
            </span>
            <div className="flex items-center gap-3">
              <label className="inline-flex items-center gap-2 px-3.5 py-2 border border-dashed border-[var(--border-strong)] bg-[var(--color-ice-blue)]/30 hover:border-[var(--color-fuchsia)] text-xs font-mono uppercase text-[var(--color-deep-blue)] rounded-arch cursor-pointer">
                <ImagePlus className="w-4 h-4 text-[var(--color-fuchsia)]" />
                <span>Attach Photos</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  onChange={handlePhotoSelect}
                  className="hidden"
                />
              </label>
              {photoNames.length > 0 && (
                <span className="text-[11px] font-mono text-[var(--ink-secondary)]">
                  {photoNames.length} file(s) staged
                </span>
              )}
            </div>
          </label>

          <p className="text-[11px] text-[var(--ink-muted)]">
            Purchase eligibility is re-verified by VIDEYA backend prior to moderation publishing (full moderation rollout in Phase 5).
          </p>

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 border border-[var(--border-strong)] text-[var(--color-deep-blue)] font-mono text-xs uppercase rounded-arch hover:border-[var(--color-fuchsia)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] disabled:opacity-60 text-white font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-arch transition-colors inline-flex items-center gap-2 cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> Submitting...
                </>
              ) : (
                'Submit Review'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
