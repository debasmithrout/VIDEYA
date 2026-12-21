import { FormEvent, useEffect, useState } from 'react';
import {
  CheckCircle2,
  EyeOff,
  Flag,
  Loader2,
  RotateCcw,
  ShieldAlert,
  X,
} from 'lucide-react';
import { InlineFeedback, ModalPortal } from '@/components/common/CommercePrimitives';
import { REVIEW_REJECTION_REASONS } from '@/components/reviews/ReviewPrimitives';
import type { ReviewRejectionReason } from '@/types/reviews';

export type ModerationDialogState =
  | { mode: 'approve'; reviewIds: string[]; titleLabel: string }
  | { mode: 'reject'; reviewIds: string[]; titleLabel: string }
  | { mode: 'hide'; reviewId: string; titleLabel: string }
  | { mode: 'restore'; reviewId: string; titleLabel: string }
  | { mode: 'dismiss_report'; reviewId: string; reportId: string; titleLabel: string };

interface ReviewModerationDialogsProps {
  dialog: ModerationDialogState;
  submitting: boolean;
  onCancel: () => void;
  onConfirmApprove: (reviewIds: string[]) => Promise<void>;
  onConfirmReject: (
    reviewIds: string[],
    reason: ReviewRejectionReason,
    internalNote: string
  ) => Promise<void>;
  onConfirmHide: (reviewId: string, reason: string) => Promise<void>;
  onConfirmRestore: (reviewId: string) => Promise<void>;
  onConfirmDismissReport: (
    reportId: string,
    reviewId: string,
    reason: string
  ) => Promise<void>;
}

export function ReviewModerationDialogs({
  dialog,
  submitting,
  onCancel,
  onConfirmApprove,
  onConfirmReject,
  onConfirmHide,
  onConfirmRestore,
  onConfirmDismissReport,
}: ReviewModerationDialogsProps) {
  const [rejectionReason, setRejectionReason] = useState<ReviewRejectionReason | ''>('');
  const [internalNote, setInternalNote] = useState('');
  const [textReason, setTextReason] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel, submitting]);

  const isReject = dialog.mode === 'reject';
  const isHide = dialog.mode === 'hide';
  const isDismiss = dialog.mode === 'dismiss_report';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg(null);

    if (dialog.mode === 'approve') {
      await onConfirmApprove(dialog.reviewIds);
      return;
    }

    if (dialog.mode === 'reject') {
      if (!rejectionReason) {
        setErrorMsg('Please select a rejection reason before continuing.');
        return;
      }
      await onConfirmReject(dialog.reviewIds, rejectionReason, internalNote);
      return;
    }

    if (dialog.mode === 'hide') {
      if (textReason.trim().length < 5) {
        setErrorMsg('Please provide a clear moderation reason (at least 5 characters) to hide this review.');
        return;
      }
      await onConfirmHide(dialog.reviewId, textReason.trim());
      return;
    }

    if (dialog.mode === 'restore') {
      await onConfirmRestore(dialog.reviewId);
      return;
    }

    if (dialog.mode === 'dismiss_report') {
      if (textReason.trim().length < 5) {
        setErrorMsg('Please state a dismissal justification (at least 5 characters).');
        return;
      }
      await onConfirmDismissReport(dialog.reportId, dialog.reviewId, textReason.trim());
    }
  };

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[65] bg-[#101820]/55 backdrop-blur-[2px] flex items-center justify-center p-4"
        role="dialog"
        aria-modal="true"
        aria-label="Confirm review moderation action"
        data-testid="review-moderation-dialog"
        onClick={() => {
          if (!submitting) onCancel();
        }}
      >
        <form
          onClick={(e) => e.stopPropagation()}
          onSubmit={handleSubmit}
          className="bg-white border border-[#E2E8F0] rounded-[12px] max-w-md w-full overflow-hidden shadow-2xl"
        >
          <div className="px-5 py-4 bg-[#F8FAFC] border-b border-[#E2E8F0] flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              {dialog.mode === 'approve' && (
                <CheckCircle2 className="w-5 h-5 text-[#16A34A] shrink-0 mt-0.5" />
              )}
              {isReject && (
                <ShieldAlert className="w-5 h-5 text-[#DC2626] shrink-0 mt-0.5" />
              )}
              {isHide && <EyeOff className="w-5 h-5 text-[#D97706] shrink-0 mt-0.5" />}
              {dialog.mode === 'restore' && (
                <RotateCcw className="w-5 h-5 text-[#0A84FF] shrink-0 mt-0.5" />
              )}
              {isDismiss && (
                <Flag className="w-5 h-5 text-[#0A84FF] shrink-0 mt-0.5" />
              )}
              <div>
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#0A84FF] block">
                  Moderation Confirmation
                </span>
                <h3 className="text-base font-bold text-[#111827] mt-0.5">
                  {dialog.titleLabel}
                </h3>
              </div>
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={onCancel}
              aria-label="Cancel moderation dialog"
              className="p-1.5 rounded-[8px] text-[#64748B] hover:bg-[#E2E8F0] hover:text-[#111827] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 space-y-4 text-xs">
            {dialog.mode === 'approve' && (
              <p className="text-[#475569] leading-relaxed">
                Publishing{' '}
                {dialog.reviewIds.length > 1
                  ? `${dialog.reviewIds.length} reviews`
                  : dialog.reviewIds[0]}{' '}
                will make customer text and approved photos visible on the public VIDEYA storefront once confirmed by the server.
              </p>
            )}

            {dialog.mode === 'restore' && (
              <p className="text-[#475569] leading-relaxed">
                Restoring review <strong className="font-mono text-[#111827]">{dialog.reviewId}</strong>{' '}
                returns it to Published visibility while preserving full prior moderation audit history.
              </p>
            )}

            {isReject && (
              <>
                <p className="text-[#475569]">
                  Rejected reviews are never permanently deleted; the record and selected reason remain in authorized audit history.
                </p>
                <label className="block space-y-1.5">
                  <span className="font-semibold text-[#111827]">
                    Rejection Reason <span className="text-[#DC2626]">*</span>
                  </span>
                  <select
                    aria-label="Rejection Reason"
                    value={rejectionReason}
                    onChange={(e) => {
                      setRejectionReason(e.target.value as ReviewRejectionReason | '');
                      if (errorMsg) setErrorMsg(null);
                    }}
                    className="w-full px-3 py-2 border border-[#CBD5E1] rounded-[8px] bg-white text-xs text-[#111827] focus:outline-none focus:border-[#0A84FF]"
                  >
                    <option value="">-- Select mandatory reason --</option>
                    {REVIEW_REJECTION_REASONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="font-semibold text-[#111827]">
                    Internal Moderation Note (Optional)
                  </span>
                  <textarea
                    rows={3}
                    maxLength={400}
                    value={internalNote}
                    onChange={(e) => setInternalNote(e.target.value)}
                    placeholder="Context for Owner/Manager audit log..."
                    className="w-full px-3 py-2 border border-[#CBD5E1] rounded-[8px] bg-white text-xs focus:outline-none focus:border-[#0A84FF]"
                  />
                </label>
              </>
            )}

            {(isHide || isDismiss) && (
              <label className="block space-y-1.5">
                <span className="font-semibold text-[#111827]">
                  {isHide ? 'Reason for Hiding Published Review' : 'Report Dismissal Reason'}{' '}
                  <span className="text-[#DC2626]">*</span>
                </span>
                <textarea
                  rows={3}
                  maxLength={400}
                  value={textReason}
                  onChange={(e) => {
                    setTextReason(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder={
                    isHide
                      ? 'State policy or privacy reason; record stays retained for audit...'
                      : 'Explain why this report does not violate VIDEYA review policy...'
                  }
                  className="w-full px-3 py-2 border border-[#CBD5E1] rounded-[8px] bg-white text-xs focus:outline-none focus:border-[#0A84FF]"
                />
              </label>
            )}

            {errorMsg && <InlineFeedback tone="error" message={errorMsg} />}

            <div className="flex justify-end gap-2 pt-3 border-t border-[#E2E8F0]">
              <button
                type="button"
                disabled={submitting}
                onClick={onCancel}
                className="px-4 py-2 border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-[#111827] text-xs font-medium rounded-[8px] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-[8px] cursor-pointer disabled:opacity-60 ${
                  isReject
                    ? 'bg-[#DC2626] hover:bg-[#B91C1C]'
                    : 'bg-[#0A84FF] hover:bg-[#006FE0]'
                }`}
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {dialog.mode === 'approve'
                  ? 'Confirm Publish'
                  : dialog.mode === 'reject'
                    ? 'Confirm Reject'
                    : dialog.mode === 'hide'
                      ? 'Confirm Hide'
                      : dialog.mode === 'restore'
                        ? 'Confirm Restore'
                        : 'Dismiss Report'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </ModalPortal>
  );
}
