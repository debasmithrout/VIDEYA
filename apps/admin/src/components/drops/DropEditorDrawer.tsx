import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Loader2, Save, X } from 'lucide-react';
import {
  ConfirmationDialog,
  InlineFeedback,
  MediaThumb,
  ModalPortal,
} from '@/components/common/CommercePrimitives';
import { CollectionProductSelector } from '@/components/collections/CollectionProductSelector';
import { validateDropSchedule } from '@/components/collections/merchandisingHelpers';
import type { AdminProduct, DropPhase, DropScheduleItem } from '@/types/admin';

export function DropEditorDrawer({
  initial,
  isNew,
  products,
  submitting,
  errorMessage,
  onClose,
  onSave,
}: {
  initial: DropScheduleItem;
  isNew: boolean;
  products: AdminProduct[];
  submitting: boolean;
  errorMessage: string | null;
  onClose: () => void;
  onSave: (drop: DropScheduleItem, isNew: boolean) => Promise<void>;
}) {
  const [draft, setDraft] = useState<DropScheduleItem>(initial);
  const [localError, setLocalError] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  useEffect(() => {
    setDraft(initial);
    setLocalError(null);
  }, [initial]);

  const isDirty = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(initial),
    [draft, initial]
  );
  const errors = useMemo(() => validateDropSchedule(draft), [draft]);

  const requestClose = () => {
    if (submitting) return;
    if (isDirty) setConfirmDiscard(true);
    else onClose();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') requestClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (Object.keys(errors).length > 0) {
      setLocalError(Object.values(errors)[0]);
      return;
    }
    setLocalError(null);
    await onSave(
      {
        ...draft,
        code: draft.code.trim().toUpperCase(),
        title: draft.title.trim(),
        campaignBannerUrl: draft.campaignBannerUrl.trim(),
      },
      isNew
    );
  };

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isNew ? 'Schedule Drop' : `Edit ${draft.code}`}
        data-testid="drop-editor-drawer"
        onClick={requestClose}
        className="fixed inset-0 z-50 flex justify-end bg-[#101820]/55 backdrop-blur-[2px]"
      >
        <form
          onSubmit={(e) => void handleSubmit(e)}
          onClick={(e) => e.stopPropagation()}
          className="flex h-full w-full max-w-2xl flex-col justify-between overflow-y-auto border-l border-[#E2E8F0] bg-white shadow-2xl"
        >
          <div className="space-y-5 p-5">
            <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] pb-4">
              <div>
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#0A84FF]">
                  IST Release Scheduler
                </span>
                <h2 className="mt-0.5 text-lg font-bold text-[#111827]">
                  {isNew ? 'Schedule Sequential Drop' : `Edit ${draft.code} — ${draft.title}`}
                </h2>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={requestClose}
                aria-label="Close drop editor"
                className="rounded-lg border border-[#E2E8F0] p-2 text-[#64748B] hover:bg-[#F8FAFC] cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {(localError || errorMessage) && (
              <InlineFeedback tone="error" message={localError ?? errorMessage ?? ''} />
            )}

            <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              <label className="space-y-1">
                <span className="font-semibold text-[#111827]">Release Code *</span>
                <input
                  required
                  disabled={submitting || !isNew}
                  value={draft.code}
                  onChange={(e) => setDraft({ ...draft, code: e.target.value })}
                  className="min-h-[40px] w-full rounded-lg border border-[#E2E8F0] px-3 font-mono text-xs text-[#111827] disabled:bg-[#F8FAFC]"
                />
                {errors.code && <span className="text-[11px] text-red-600">{errors.code}</span>}
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-[#111827]">Phase (Backend Evaluated)</span>
                <select
                  disabled={submitting}
                  value={draft.phase}
                  onChange={(e) => setDraft({ ...draft, phase: e.target.value as DropPhase })}
                  className="min-h-[40px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs text-[#111827]"
                >
                  <option value="upcoming">Upcoming</option>
                  <option value="live">Live</option>
                  <option value="past">Past</option>
                </select>
              </label>

              <label className="space-y-1 sm:col-span-2">
                <span className="font-semibold text-[#111827]">Drop Campaign Title *</span>
                <input
                  required
                  disabled={submitting}
                  value={draft.title}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  className="min-h-[40px] w-full rounded-lg border border-[#E2E8F0] px-3 text-sm text-[#111827]"
                />
                {errors.title && <span className="text-[11px] text-red-600">{errors.title}</span>}
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-[#111827]">Launch Window (IST) *</span>
                <input
                  type="datetime-local"
                  disabled={submitting}
                  value={draft.launchDateIst}
                  onChange={(e) => setDraft({ ...draft, launchDateIst: e.target.value })}
                  className="min-h-[40px] w-full rounded-lg border border-[#E2E8F0] px-3 font-mono text-xs text-[#111827]"
                />
                {errors.launchDateIst && (
                  <span className="text-[11px] text-red-600">{errors.launchDateIst}</span>
                )}
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-[#111827]">End Window (IST) *</span>
                <input
                  type="datetime-local"
                  disabled={submitting}
                  value={draft.endDateIst}
                  onChange={(e) => setDraft({ ...draft, endDateIst: e.target.value })}
                  className="min-h-[40px] w-full rounded-lg border border-[#E2E8F0] px-3 font-mono text-xs text-[#111827]"
                />
                {errors.endDateIst && (
                  <span className="text-[11px] text-red-600">{errors.endDateIst}</span>
                )}
              </label>

              <div className="space-y-1.5 sm:col-span-2">
                <span className="block font-semibold text-[#111827]">Campaign Banner Media</span>
                <div className="flex items-center gap-3">
                  <MediaThumb
                    src={draft.campaignBannerUrl}
                    alt={draft.title}
                    sizeClass="h-12 w-12"
                  />
                  <input
                    disabled={submitting}
                    value={draft.campaignBannerUrl}
                    onChange={(e) =>
                      setDraft({ ...draft, campaignBannerUrl: e.target.value })
                    }
                    className="min-h-[40px] flex-1 rounded-lg border border-[#E2E8F0] px-3 font-mono text-xs text-[#111827]"
                  />
                </div>
              </div>

              <label className="flex min-h-[40px] items-center gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 sm:col-span-2">
                <input
                  type="checkbox"
                  disabled={submitting}
                  checked={draft.preOrderEnabled}
                  onChange={(e) =>
                    setDraft({ ...draft, preOrderEnabled: e.target.checked })
                  }
                  className="h-4 w-4 rounded border-[#CBD5E1] text-[#0A84FF]"
                />
                <span className="font-medium text-[#111827]">
                  Allow linked pre-order reservations during drop window
                </span>
              </label>
            </div>

            <section className="border-t border-[#E2E8F0] pt-4">
              <CollectionProductSelector
                products={products}
                selectedIds={draft.productIds}
                disabled={submitting}
                onChange={(nextIds) => setDraft({ ...draft, productIds: nextIds })}
              />
            </section>
          </div>

          <div className="sticky bottom-0 flex items-center justify-between gap-3 border-t border-[#E2E8F0] bg-white px-5 py-3.5">
            <span className="text-[11px] text-[#64748B]">
              Phase flips strictly after backend `evaluate-schedule` check.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={requestClose}
                className="min-h-[40px] rounded-lg border border-[#E2E8F0] bg-white px-4 text-xs font-semibold text-[#111827] hover:bg-[#F8FAFC] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0A84FF] px-4 text-xs font-semibold text-white hover:bg-[#006FE0] disabled:opacity-60 cursor-pointer"
              >
                {submitting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {submitting ? 'Saving...' : 'Save Drop Schedule'}
              </button>
            </div>
          </div>
        </form>
      </div>

      <ConfirmationDialog
        open={confirmDiscard}
        title="Discard unsaved drop changes?"
        description="Schedule dates, banner URL, and linked SKUs will revert to their saved state."
        confirmLabel="Discard"
        tone="primary"
        onCancel={() => setConfirmDiscard(false)}
        onConfirm={() => {
          setConfirmDiscard(false);
          onClose();
        }}
      />
    </ModalPortal>
  );
}
