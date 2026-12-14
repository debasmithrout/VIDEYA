import { FormEvent, useState } from 'react';
import { Percent, Plus, ShieldAlert, X } from 'lucide-react';
import { PageHeader, PermissionRequired, StatusBadge } from '@/components/common/AdminPrimitives';
import { V1_ADMIN_SCOPE } from '@/config/v1Scope';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { useAdminStore } from '@/context/AdminStoreContext';
import type { DiscountOffer, DiscountScope, DiscountType } from '@/types/admin';
import { formatInr } from '@/utils/format';

export function DiscountsDeferredView() {
  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="VIDEYA V1.1 DEFERRED MODULE"
        title="Discounts & Promotions"
        description="Browser-based Admin Coupon CRUD (/api/v1/admin/discounts) is deferred to VIDEYA v1.1. Storefront promo codes execute server-side through seeded backend coupon validation (/api/v1/checkout/coupons/validate)."
      />
      <div className="p-4 bg-white border border-[var(--border-strong)] rounded-arch text-xs text-[#134371] space-y-1.5">
        <p className="font-semibold">Controlled v1.0 Discount Policy</p>
        <p className="text-[var(--ink-secondary)]">
          Discount eligibility and coupon redemption remain enforced strictly on the backend database/environment in v1.0 without unpersisted browser-side mutations.
        </p>
      </div>
    </div>
  );
}

export function DiscountsPage() {
  if (!V1_ADMIN_SCOPE.enableDiscountsCrud) {
    return (
      <PermissionRequired permission="discounts:read">
        <DiscountsDeferredView />
      </PermissionRequired>
    );
  }

  return (
    <PermissionRequired permission="discounts:read">
      <DiscountsContent />
    </PermissionRequired>
  );
}

function DiscountsContent() {
  const { hasPermission } = useAdminAuth();
  const { usingDevFixtures, discounts, saveDiscount, toggleDiscountActive } = useAdminStore();
  const canWrite = hasPermission('discounts:write');

  const [editing, setEditing] = useState<{ offer: DiscountOffer; isNew: boolean } | null>(null);
  const [previewCartInr, setPreviewCartInr] = useState(14990);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    if (!editing || !canWrite) return;
    const o = editing.offer;
    if (!o.code.trim() || !o.title.trim() || o.value <= 0) return;
    saveDiscount({ ...o, code: o.code.trim().toUpperCase() }, editing.isNew);
    setFeedback(`Saved coupon "${o.code.toUpperCase()}".`);
    setEditing(null);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="PROMOTIONS & COUPON ENGINE"
        title="Discounts & Promotions"
        description="Configure percentage or fixed INR discounts with product/collection scope, minimum order thresholds, and IST validity windows."
        actions={
          canWrite && (
            <button
              type="button"
              onClick={() =>
                setEditing({
                  isNew: true,
                  offer: {
                    id: `dsc-${Date.now()}`,
                    code: '',
                    title: '',
                    type: 'percentage',
                    value: 15,
                    scope: 'all',
                    targetIds: [],
                    minOrderInr: 5000,
                    startDateIst: '2026-12-02T00:00',
                    endDateIst: '2026-12-31T23:59',
                    usageLimit: 200,
                    usageCount: 0,
                    active: true,
                  },
                })
              }
              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#DB0D75] hover:bg-[#134371] text-white font-mono text-xs font-semibold uppercase rounded-sharp cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Create Offer
            </button>
          )
        }
      />

      <div className="p-3.5 bg-white border border-[var(--border-subtle)] rounded-arch flex items-start gap-2.5 text-xs">
        <ShieldAlert className="w-4 h-4 text-[#DB0D75] shrink-0 mt-0.5" />
        <span>
          Validation Boundary: Preview shows eligibility rules locally. Final coupon redemption and order discount deductions execute strictly on backend checkout validation.
        </span>
      </div>

      {!usingDevFixtures && (
        <div
          role="status"
          className="p-3.5 bg-[#D8E2EB]/45 border-l-4 border-[#134371] text-xs text-[#134371]"
        >
          <strong>Backend Endpoint Pending:</strong> Dedicated coupon CRUD endpoints (<code>/api/v1/admin/discounts</code>) are not yet available in backend <code>e8e67f65</code>; live promo persistence awaits Dev backend delivery.
        </div>
      )}

      {feedback && (
        <div className="bg-white border-l-4 border-[#DB0D75] px-4 py-3 text-xs font-medium flex justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} className="font-mono text-[10px] text-[#DB0D75]">
            DISMISS
          </button>
        </div>
      )}

      {/* Eligibility Preview Simulator */}
      <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-4 flex flex-wrap items-center justify-between gap-3 text-xs card-elevation">
        <div className="flex items-center gap-2">
          <Percent className="w-4 h-4 text-[#DB0D75]" />
          <span className="font-mono font-bold uppercase text-[#134371]">
            Eligibility Preview Basket (INR):
          </span>
        </div>
        <input
          type="number"
          min={0}
          value={previewCartInr}
          onChange={(e) => setPreviewCartInr(Math.max(0, Number(e.target.value) || 0))}
          className="px-3 py-1.5 border border-[var(--border-strong)] font-mono rounded-sharp w-36"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {discounts.map((d) => {
          const eligible = d.active && previewCartInr >= d.minOrderInr;
          const estimatedDeduction = eligible
            ? d.type === 'percentage'
              ? Math.round((previewCartInr * d.value) / 100)
              : Math.min(previewCartInr, d.value)
            : 0;

          return (
            <article
              key={d.id}
              className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 space-y-3 card-elevation"
            >
              <div className="flex items-center justify-between">
                <span className="px-2.5 py-1 bg-[#134371] text-white font-mono text-xs font-bold tracking-[0.14em] rounded-sharp">
                  {d.code}
                </span>
                <StatusBadge
                  label={d.active ? 'ACTIVE' : 'PAUSED'}
                  tone={d.active ? 'fuchsia' : 'ice'}
                />
              </div>
              <h2 className="text-lg font-bold text-[#134371] uppercase">{d.title}</h2>
              <div className="grid grid-cols-2 gap-2 text-xs p-3 bg-[#D8E2EB]/30 rounded-sharp font-mono">
                <div>
                  <span className="text-[10px] text-[var(--ink-muted)] block">BENEFIT</span>
                  <strong>{d.type === 'percentage' ? `${d.value}% OFF` : `${formatInr(d.value)} OFF`}</strong>
                </div>
                <div>
                  <span className="text-[10px] text-[var(--ink-muted)] block">SCOPE</span>
                  <strong className="uppercase">{d.scope}</strong>
                </div>
                <div>
                  <span className="text-[10px] text-[var(--ink-muted)] block">MIN ORDER</span>
                  <span>{formatInr(d.minOrderInr)}</span>
                </div>
                <div>
                  <span className="text-[10px] text-[var(--ink-muted)] block">USAGE</span>
                  <span>
                    {d.usageCount} / {d.usageLimit ?? 'Unlimited'}
                  </span>
                </div>
              </div>
              <p className="font-mono text-[10px] text-[var(--ink-muted)]">
                Preview on {formatInr(previewCartInr)}:{' '}
                <strong className="text-[#DB0D75]">
                  {eligible ? `-${formatInr(estimatedDeduction)} eligible` : 'Does not meet conditions'}
                </strong>
              </p>
              {canWrite && (
                <div className="flex gap-2 pt-2 border-t border-[var(--border-subtle)]">
                  <button
                    type="button"
                    onClick={() => setEditing({ offer: { ...d }, isNew: false })}
                    className="px-3 py-1.5 border border-[var(--border-strong)] font-mono text-[10px] uppercase rounded-sharp cursor-pointer"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleDiscountActive(d.id, !d.active)}
                    className="px-3 py-1.5 bg-[#134371] text-white font-mono text-[10px] uppercase rounded-sharp cursor-pointer"
                  >
                    {d.active ? 'Deactivate' : 'Activate'}
                  </button>
                </div>
              )}
            </article>
          );
        })}
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 bg-[#134371]/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSave}
            className="bg-white border border-[#134371] rounded-arch max-w-lg w-full p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold uppercase text-[#134371]">
                {editing.isNew ? 'Create Discount Offer' : 'Edit Discount Offer'}
              </h2>
              <button type="button" onClick={() => setEditing(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-mono text-[10px] uppercase">Coupon Code *</span>
                <input
                  required
                  value={editing.offer.code}
                  onChange={(e) =>
                    setEditing({ ...editing, offer: { ...editing.offer, code: e.target.value } })
                  }
                  className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono uppercase"
                />
              </label>
              <label className="space-y-1">
                <span className="font-mono text-[10px] uppercase">Offer Title *</span>
                <input
                  required
                  value={editing.offer.title}
                  onChange={(e) =>
                    setEditing({ ...editing, offer: { ...editing.offer, title: e.target.value } })
                  }
                  className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp"
                />
              </label>
              <label className="space-y-1">
                <span className="font-mono text-[10px] uppercase">Discount Type</span>
                <select
                  value={editing.offer.type}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      offer: { ...editing.offer, type: e.target.value as DiscountType },
                    })
                  }
                  className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp"
                >
                  <option value="percentage">Percentage (%)</option>
                  <option value="fixed_inr">Fixed Amount (INR)</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-mono text-[10px] uppercase">Value *</span>
                <input
                  type="number"
                  min={1}
                  required
                  value={editing.offer.value}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      offer: { ...editing.offer, value: Number(e.target.value) || 0 },
                    })
                  }
                  className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="font-mono text-[10px] uppercase">Scope</span>
                <select
                  value={editing.offer.scope}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      offer: { ...editing.offer, scope: e.target.value as DiscountScope },
                    })
                  }
                  className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp uppercase"
                >
                  <option value="all">Storewide</option>
                  <option value="collection">Collection-Specific</option>
                  <option value="product">Product-Specific</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-mono text-[10px] uppercase">Min Order (INR)</span>
                <input
                  type="number"
                  min={0}
                  value={editing.offer.minOrderInr}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      offer: { ...editing.offer, minOrderInr: Number(e.target.value) || 0 },
                    })
                  }
                  className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 border border-[var(--border-strong)] font-mono text-xs uppercase rounded-sharp"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-[#DB0D75] text-white font-mono text-xs uppercase font-semibold rounded-sharp"
              >
                Save Offer
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
