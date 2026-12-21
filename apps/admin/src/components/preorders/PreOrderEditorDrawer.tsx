import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Loader2, Save, X } from 'lucide-react';
import {
  ConfirmationDialog,
  InlineFeedback,
  MediaThumb,
  ModalPortal,
} from '@/components/common/CommercePrimitives';
import {
  PREORDER_STATUSES,
  validatePreOrderDraft,
} from '@/components/preorders/preOrderHelpers';
import type { AdminProduct, PreOrderCampaign, PreOrderStatus } from '@/types/admin';

export function PreOrderEditorDrawer({
  initial,
  isNew,
  products,
  submitting,
  errorMessage,
  onClose,
  onSave,
}: {
  initial: PreOrderCampaign;
  isNew: boolean;
  products: AdminProduct[];
  submitting: boolean;
  errorMessage: string | null;
  onClose: () => void;
  onSave: (campaign: PreOrderCampaign, isNew: boolean) => Promise<void>;
}) {
  const [draft, setDraft] = useState<PreOrderCampaign>(initial);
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
  const errors = useMemo(() => validatePreOrderDraft(draft), [draft]);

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
        productName: draft.productName.trim(),
        skuPrefix: draft.skuPrefix.trim(),
        imageUrl: draft.imageUrl.trim(),
        notes: draft.notes?.trim(),
      },
      isNew
    );
  };

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isNew ? 'Create Pre-Order Campaign' : `Edit ${draft.productName}`}
        data-testid="preorder-editor-drawer"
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
                  Pre-Order Allocation Form
                </span>
                <h2 className="mt-0.5 text-lg font-bold text-[#111827]">
                  {isNew ? 'Create Pre-Order Campaign' : draft.productName}
                </h2>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={requestClose}
                aria-label="Close pre-order editor"
                className="rounded-lg border border-[#E2E8F0] p-2 text-[#64748B] hover:bg-[#F8FAFC] cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {(localError || errorMessage) && (
              <InlineFeedback tone="error" message={localError ?? errorMessage ?? ''} />
            )}

            <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              {isNew && (
                <label className="flex items-center gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 sm:col-span-2">
                  <input
                    type="checkbox"
                    disabled={submitting}
                    checked={draft.isNewDraft}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        isNewDraft: e.target.checked,
                        productId: e.target.checked ? null : products[0]?.id ?? null,
                      })
                    }
                    className="h-4 w-4 rounded border-[#CBD5E1] text-[#0A84FF]"
                  />
                  <span className="font-medium text-[#111827]">
                    Create as New Unreleased Draft (unlinked from ready catalog)
                  </span>
                </label>
              )}

              {!draft.isNewDraft && isNew && (
                <label className="space-y-1 sm:col-span-2">
                  <span className="font-semibold text-[#111827]">Link Ready Product</span>
                  <select
                    disabled={submitting}
                    value={draft.productId ?? ''}
                    onChange={(e) => {
                      const prod = products.find((p) => p.id === e.target.value);
                      setDraft({
                        ...draft,
                        productId: e.target.value,
                        productName: prod ? `${prod.name} — Pre-Order` : draft.productName,
                        skuPrefix: prod ? `${prod.skuPrefix}-PRE` : draft.skuPrefix,
                        preOrderPriceInr: prod
                          ? prod.salePriceInr ?? prod.regularPriceInr
                          : draft.preOrderPriceInr,
                      });
                    }}
                    className="min-h-[40px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs text-[#111827]"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.skuPrefix})
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label className="space-y-1 sm:col-span-2">
                <span className="font-semibold text-[#111827]">Campaign Title *</span>
                <input
                  required
                  disabled={submitting}
                  value={draft.productName}
                  onChange={(e) => setDraft({ ...draft, productName: e.target.value })}
                  className="min-h-[40px] w-full rounded-lg border border-[#E2E8F0] px-3 text-sm text-[#111827]"
                />
                {errors.productName && (
                  <span className="text-[11px] text-red-600">{errors.productName}</span>
                )}
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-[#111827]">SKU Prefix *</span>
                <input
                  required
                  disabled={submitting || !isNew}
                  value={draft.skuPrefix}
                  onChange={(e) => setDraft({ ...draft, skuPrefix: e.target.value })}
                  className="min-h-[40px] w-full rounded-lg border border-[#E2E8F0] px-3 font-mono text-xs text-[#111827] disabled:bg-[#F8FAFC]"
                />
                {errors.skuPrefix && (
                  <span className="text-[11px] text-red-600">{errors.skuPrefix}</span>
                )}
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-[#111827]">Operational Status</span>
                <select
                  disabled={submitting}
                  value={draft.status}
                  onChange={(e) =>
                    setDraft({ ...draft, status: e.target.value as PreOrderStatus })
                  }
                  className="min-h-[40px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs text-[#111827]"
                >
                  {PREORDER_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-[#111827]">Pre-Order Price (INR) *</span>
                <input
                  type="number"
                  min={1}
                  required
                  disabled={submitting}
                  value={draft.preOrderPriceInr}
                  onChange={(e) =>
                    setDraft({ ...draft, preOrderPriceInr: Number(e.target.value) || 0 })
                  }
                  className="min-h-[40px] w-full rounded-lg border border-[#E2E8F0] px-3 font-mono text-xs text-[#111827]"
                />
                {errors.preOrderPriceInr && (
                  <span className="text-[11px] text-red-600">{errors.preOrderPriceInr}</span>
                )}
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-[#111827]">Max Quantity Limit *</span>
                <input
                  type="number"
                  min={1}
                  required
                  disabled={submitting}
                  value={draft.maxQuantityLimit}
                  onChange={(e) =>
                    setDraft({ ...draft, maxQuantityLimit: Number(e.target.value) || 0 })
                  }
                  className="min-h-[40px] w-full rounded-lg border border-[#E2E8F0] px-3 font-mono text-xs text-[#111827]"
                />
                {errors.maxQuantityLimit && (
                  <span className="text-[11px] text-red-600">{errors.maxQuantityLimit}</span>
                )}
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-[#111827]">Opening Date (IST) *</span>
                <input
                  type="datetime-local"
                  disabled={submitting}
                  value={draft.openDateIst}
                  onChange={(e) => setDraft({ ...draft, openDateIst: e.target.value })}
                  className="min-h-[40px] w-full rounded-lg border border-[#E2E8F0] px-3 font-mono text-xs text-[#111827]"
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-[#111827]">Closing Date (IST) *</span>
                <input
                  type="datetime-local"
                  disabled={submitting}
                  value={draft.closeDateIst}
                  onChange={(e) => setDraft({ ...draft, closeDateIst: e.target.value })}
                  className="min-h-[40px] w-full rounded-lg border border-[#E2E8F0] px-3 font-mono text-xs text-[#111827]"
                />
                {errors.closeDateIst && (
                  <span className="text-[11px] text-red-600">{errors.closeDateIst}</span>
                )}
              </label>

              <label className="space-y-1 sm:col-span-2">
                <span className="font-semibold text-[#111827]">Estimated Dispatch Date *</span>
                <input
                  type="date"
                  disabled={submitting}
                  value={draft.estimatedDispatchDateIst}
                  onChange={(e) =>
                    setDraft({ ...draft, estimatedDispatchDateIst: e.target.value })
                  }
                  className="min-h-[40px] w-full rounded-lg border border-[#E2E8F0] px-3 font-mono text-xs text-[#111827]"
                />
                {errors.estimatedDispatchDateIst && (
                  <span className="text-[11px] text-red-600">{errors.estimatedDispatchDateIst}</span>
                )}
              </label>

              <div className="space-y-1.5 sm:col-span-2">
                <span className="block font-semibold text-[#111827]">Campaign Media URL</span>
                <div className="flex items-center gap-3">
                  <MediaThumb src={draft.imageUrl} alt={draft.productName} sizeClass="h-12 w-12" />
                  <input
                    disabled={submitting}
                    value={draft.imageUrl}
                    onChange={(e) => setDraft({ ...draft, imageUrl: e.target.value })}
                    className="min-h-[40px] flex-1 rounded-lg border border-[#E2E8F0] px-3 font-mono text-xs text-[#111827]"
                  />
                </div>
              </div>

              <label className="space-y-1 sm:col-span-2">
                <span className="font-semibold text-[#111827]">Operational Notes</span>
                <textarea
                  rows={2}
                  disabled={submitting}
                  value={draft.notes ?? ''}
                  onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                  className="w-full rounded-lg border border-[#E2E8F0] p-3 text-xs text-[#111827]"
                />
              </label>
            </div>
          </div>

          <div className="sticky bottom-0 flex items-center justify-between gap-3 border-t border-[#E2E8F0] bg-white px-5 py-3.5">
            <span className="text-[11px] text-[#64748B]">
              Syncs strictly via `/api/v1/admin/pre-orders`.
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
                {submitting ? 'Saving...' : 'Save Pre-Order'}
              </button>
            </div>
          </div>
        </form>
      </div>

      <ConfirmationDialog
        open={confirmDiscard}
        title="Discard unsaved pre-order changes?"
        description="Allocation limits, pricing, and IST window edits will revert cleanly."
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
