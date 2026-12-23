import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Loader2, Save, X } from 'lucide-react';
import {
  ConfirmationDialog,
  InlineFeedback,
  MediaThumb,
  ModalPortal,
} from '@/components/common/CommercePrimitives';
import { CollectionProductSelector } from '@/components/collections/CollectionProductSelector';
import { validateCollectionDraft } from '@/components/collections/merchandisingHelpers';
import type { AdminCollection, AdminProduct } from '@/types/admin';

export function CollectionEditorDrawer({
  initial,
  isNew,
  products,
  submitting,
  errorMessage,
  onClose,
  onSave,
}: {
  initial: AdminCollection;
  isNew: boolean;
  products: AdminProduct[];
  submitting: boolean;
  errorMessage: string | null;
  onClose: () => void;
  onSave: (col: AdminCollection, isNew: boolean) => Promise<void>;
}) {
  const [draft, setDraft] = useState<AdminCollection>(initial);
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

  const errors = useMemo(() => validateCollectionDraft(draft), [draft]);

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
        title: draft.title.trim(),
        slug: draft.slug.trim().toLowerCase(),
        description: draft.description.trim(),
        coverImageUrl: draft.coverImageUrl.trim(),
      },
      isNew
    );
  };

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isNew ? 'Create Collection' : `Edit ${draft.title}`}
        data-testid="collection-editor-drawer"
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
                  {isNew ? 'Create Collection' : `Edit Collection · /${draft.slug}`}
                </span>
                <h2 className="mt-0.5 text-lg font-bold text-[#111827]">
                  {isNew ? 'New Merchandising Collection' : draft.title}
                </h2>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={requestClose}
                aria-label="Close collection editor"
                className="rounded-lg border border-[#E2E8F0] p-2 text-[#64748B] hover:bg-[#F8FAFC] cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {(localError || errorMessage) && (
              <InlineFeedback tone="error" message={localError ?? errorMessage ?? ''} />
            )}

            <section className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              <label className="space-y-1 sm:col-span-2">
                <span className="font-semibold text-[#111827]">Collection Title *</span>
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
                <span className="font-semibold text-[#111827]">
                  Slug {isNew ? '*' : '(Locked Identifier)'}
                </span>
                <input
                  required
                  disabled={submitting || !isNew}
                  value={draft.slug}
                  onChange={(e) => setDraft({ ...draft, slug: e.target.value })}
                  className="min-h-[40px] w-full rounded-lg border border-[#E2E8F0] px-3 font-mono text-xs text-[#111827] disabled:bg-[#F8FAFC] disabled:text-[#64748B]"
                />
                {errors.slug && <span className="text-[11px] text-red-600">{errors.slug}</span>}
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-[#111827]">Display Order</span>
                <input
                  type="number"
                  min={1}
                  disabled={submitting}
                  value={draft.sortOrder}
                  onChange={(e) =>
                    setDraft({ ...draft, sortOrder: Math.max(1, Number(e.target.value) || 1) })
                  }
                  className="min-h-[40px] w-full rounded-lg border border-[#E2E8F0] px-3 font-mono text-xs text-[#111827]"
                />
              </label>

              <label className="space-y-1 sm:col-span-2">
                <span className="font-semibold text-[#111827]">Description</span>
                <textarea
                  rows={2}
                  disabled={submitting}
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  className="w-full rounded-lg border border-[#E2E8F0] p-3 text-xs text-[#111827]"
                />
              </label>

              <div className="space-y-1.5 sm:col-span-2">
                <span className="block font-semibold text-[#111827]">Cover Media URL</span>
                <div className="flex items-center gap-3">
                  <MediaThumb src={draft.coverImageUrl} alt={draft.title} sizeClass="h-12 w-12" />
                  <input
                    disabled={submitting}
                    value={draft.coverImageUrl}
                    onChange={(e) => setDraft({ ...draft, coverImageUrl: e.target.value })}
                    placeholder="https://res.cloudinary.com/... or curated /images/ path"
                    className="min-h-[40px] flex-1 rounded-lg border border-[#E2E8F0] px-3 font-mono text-xs text-[#111827]"
                  />
                </div>
              </div>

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
                <span className="font-semibold text-[#111827]">Closing Window (Optional IST)</span>
                <input
                  type="datetime-local"
                  disabled={submitting}
                  value={draft.closingDateIst ?? ''}
                  onChange={(e) =>
                    setDraft({ ...draft, closingDateIst: e.target.value || null })
                  }
                  className="min-h-[40px] w-full rounded-lg border border-[#E2E8F0] px-3 font-mono text-xs text-[#111827]"
                />
                {errors.closingDateIst && (
                  <span className="text-[11px] text-red-600">{errors.closingDateIst}</span>
                )}
              </label>
            </section>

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
              {isNew ? 'Saved as Draft until explicitly published.' : 'Awaits backend confirmation.'}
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
                {submitting ? 'Saving...' : 'Save Collection'}
              </button>
            </div>
          </div>
        </form>
      </div>

      <ConfirmationDialog
        open={confirmDiscard}
        title="Discard unsaved collection edits?"
        description="Any edits to collection metadata, IST window, or product ordering will be lost."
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
