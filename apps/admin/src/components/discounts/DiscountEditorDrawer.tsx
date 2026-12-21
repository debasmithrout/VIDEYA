import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Save, X } from 'lucide-react';
import {
  ConfirmationDialog,
  InlineFeedback,
  ModalPortal,
} from '@/components/common/CommercePrimitives';
import { validateDiscountDraft } from '@/components/discounts/DiscountOverview';
import type { DiscountOffer, DiscountScope, DiscountType } from '@/types/admin';

export function DiscountEditorDrawer({
  initial,
  isNew,
  onClose,
  onSave,
}: {
  initial: DiscountOffer;
  isNew: boolean;
  onClose: () => void;
  onSave: (offer: DiscountOffer, isNew: boolean) => void;
}) {
  const [draft, setDraft] = useState<DiscountOffer>(initial);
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
  const errors = useMemo(() => validateDiscountDraft(draft), [draft]);

  const requestClose = () => {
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

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (Object.keys(errors).length > 0) {
      setLocalError(Object.values(errors)[0]);
      return;
    }
    setLocalError(null);
    onSave(
      {
        ...draft,
        code: draft.code.trim().toUpperCase(),
        title: draft.title.trim(),
      },
      isNew
    );
  };

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isNew ? 'Create Promotion' : `Edit ${draft.code}`}
        onClick={requestClose}
        className="fixed inset-0 z-50 flex justify-end bg-[#101820]/55 backdrop-blur-[2px]"
      >
        <form
          onSubmit={handleSubmit}
          onClick={(e) => e.stopPropagation()}
          className="flex h-full w-full max-w-xl flex-col justify-between overflow-y-auto border-l border-[#E2E8F0] bg-white shadow-2xl"
        >
          <div className="space-y-5 p-5">
            <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] pb-4">
              <div>
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#0A84FF]">
                  v1.1 Promotion Config (QA / Session Only)
                </span>
                <h2 className="mt-0.5 text-lg font-bold text-[#111827]">
                  {isNew ? 'Create Discount Rule' : `Edit ${draft.code}`}
                </h2>
              </div>
              <button
                type="button"
                onClick={requestClose}
                aria-label="Close promotion editor"
                className="rounded-lg border border-[#E2E8F0] p-2 text-[#64748B] hover:bg-[#F8FAFC] cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {localError && <InlineFeedback tone="error" message={localError} />}

            <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              <label className="space-y-1">
                <span className="font-semibold text-[#111827]">Coupon Code *</span>
                <input
                  required
                  value={draft.code}
                  onChange={(e) => setDraft({ ...draft, code: e.target.value.toUpperCase() })}
                  className="min-h-[40px] w-full rounded-lg border border-[#E2E8F0] px-3 font-mono text-xs uppercase text-[#111827]"
                />
                {errors.code && <span className="text-[11px] text-red-600">{errors.code}</span>}
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-[#111827]">Discount Type</span>
                <select
                  value={draft.type}
                  onChange={(e) => setDraft({ ...draft, type: e.target.value as DiscountType })}
                  className="min-h-[40px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs text-[#111827]"
                >
                  <option value="percentage">Percentage (%)</option>
                  <option value="fixed_inr">Fixed INR (Rs.)</option>
                </select>
              </label>

              <label className="space-y-1 sm:col-span-2">
                <span className="font-semibold text-[#111827]">Promotion Title *</span>
                <input
                  required
                  value={draft.title}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  className="min-h-[40px] w-full rounded-lg border border-[#E2E8F0] px-3 text-sm text-[#111827]"
                />
                {errors.title && <span className="text-[11px] text-red-600">{errors.title}</span>}
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-[#111827]">
                  Benefit Value ({draft.type === 'percentage' ? '%' : 'INR'}) *
                </span>
                <input
                  type="number"
                  min={1}
                  required
                  value={draft.value}
                  onChange={(e) => setDraft({ ...draft, value: Number(e.target.value) || 0 })}
                  className="min-h-[40px] w-full rounded-lg border border-[#E2E8F0] px-3 font-mono text-xs text-[#111827]"
                />
                {errors.value && <span className="text-[11px] text-red-600">{errors.value}</span>}
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-[#111827]">Minimum Order (INR)</span>
                <input
                  type="number"
                  min={0}
                  value={draft.minOrderInr}
                  onChange={(e) =>
                    setDraft({ ...draft, minOrderInr: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="min-h-[40px] w-full rounded-lg border border-[#E2E8F0] px-3 font-mono text-xs text-[#111827]"
                />
                {errors.minOrderInr && (
                  <span className="text-[11px] text-red-600">{errors.minOrderInr}</span>
                )}
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-[#111827]">Eligibility Scope</span>
                <select
                  value={draft.scope}
                  onChange={(e) => setDraft({ ...draft, scope: e.target.value as DiscountScope })}
                  className="min-h-[40px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs text-[#111827]"
                >
                  <option value="all">All Storefront Items</option>
                  <option value="collection">Specific Collection</option>
                  <option value="product">Specific Product</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-[#111827]">Usage Cap (Optional)</span>
                <input
                  type="number"
                  min={1}
                  value={draft.usageLimit ?? ''}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      usageLimit: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                  placeholder="Unlimited"
                  className="min-h-[40px] w-full rounded-lg border border-[#E2E8F0] px-3 font-mono text-xs text-[#111827]"
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-[#111827]">Start Date (IST)</span>
                <input
                  type="datetime-local"
                  value={draft.startDateIst}
                  onChange={(e) => setDraft({ ...draft, startDateIst: e.target.value })}
                  className="min-h-[40px] w-full rounded-lg border border-[#E2E8F0] px-3 font-mono text-xs text-[#111827]"
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-[#111827]">Expiry Date (IST)</span>
                <input
                  type="datetime-local"
                  value={draft.endDateIst}
                  onChange={(e) => setDraft({ ...draft, endDateIst: e.target.value })}
                  className="min-h-[40px] w-full rounded-lg border border-[#E2E8F0] px-3 font-mono text-xs text-[#111827]"
                />
                {errors.endDateIst && (
                  <span className="text-[11px] text-red-600">{errors.endDateIst}</span>
                )}
              </label>
            </div>
          </div>

          <div className="sticky bottom-0 flex items-center justify-between gap-3 border-t border-[#E2E8F0] bg-white px-5 py-3.5">
            <span className="text-[11px] text-[#64748B]">
              Session preview only — `/admin/discounts` pending backend delivery.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={requestClose}
                className="min-h-[40px] rounded-lg border border-[#E2E8F0] bg-white px-4 text-xs font-semibold text-[#111827] hover:bg-[#F8FAFC] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0A84FF] px-4 text-xs font-semibold text-white hover:bg-[#006FE0] cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                Save Session Offer
              </button>
            </div>
          </div>
        </form>
      </div>

      <ConfirmationDialog
        open={confirmDiscard}
        title="Discard unsaved promotion draft?"
        description="Pending changes to code rules and IST schedule will be discarded."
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
