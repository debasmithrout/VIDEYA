import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Eye, Lock, Percent, Plus, ShieldAlert } from 'lucide-react';
import {
  EmptyState,
  PageHeader,
  PermissionRequired,
  StatusBadge,
} from '@/components/common/AdminPrimitives';
import {
  FilterChipBar,
  InlineFeedback,
  SearchField,
} from '@/components/common/CommercePrimitives';
import { DiscountEditorDrawer } from '@/components/discounts/DiscountEditorDrawer';
import {
  DiscountOverview,
  classifyDiscountLifecycle,
} from '@/components/discounts/DiscountOverview';
import { PromotionDirectory } from '@/components/discounts/PromotionDirectory';
import { V1_ADMIN_SCOPE } from '@/config/v1Scope';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { useAdminStore } from '@/context/AdminStoreContext';
import { isDevFixtureModeEnabled } from '@/services/adminApiClient';
import type { DiscountOffer } from '@/types/admin';

export function DiscountsDeferredView({
  canPreviewQa = false,
  onOpenQaPreview,
}: {
  canPreviewQa?: boolean;
  onOpenQaPreview?: () => void;
}) {
  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      <PageHeader
        eyebrow="VIDEYA V1.1 DEFERRED MODULE"
        title="Discounts & Promotions"
        description="Browser-based Admin Coupon CRUD (/api/v1/admin/discounts) is deferred to VIDEYA v1.1. Storefront promo validation runs exclusively server-side through /api/v1/checkout/coupons/validate."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge label="v1.0 Gated (Deferred)" tone="warning" />
            {canPreviewQa && onOpenQaPreview && (
              <button
                type="button"
                onClick={onOpenQaPreview}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#101820] px-3.5 text-xs font-semibold text-white hover:bg-[#1E293B] cursor-pointer"
              >
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                Open QA Preview Only
              </button>
            )}
          </div>
        }
      />

      <div className="admin-card p-5 space-y-3 text-xs">
        <div className="flex items-center gap-2 font-semibold text-[#111827]">
          <Lock className="h-4 w-4 text-amber-600" aria-hidden="true" />
          Controlled v1.0 Discount Policy
        </div>
        <p className="leading-relaxed text-[#475569]">
          Discount eligibility, coupon stacking prevention, and order deduction amounts remain
          enforced strictly on backend checkout validation in v1.0 without unpersisted browser-side
          mutations.
        </p>
      </div>

      <EmptyState
        title="Promotions CRUD Scheduled for v1.1"
        message="Production builds lock browser-side discount editing until /api/v1/admin/discounts is delivered."
        action={
          canPreviewQa && onOpenQaPreview ? (
            <button
              type="button"
              onClick={onOpenQaPreview}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#0A84FF] bg-[#EFF6FF] px-4 text-xs font-semibold text-[#0A84FF] hover:bg-[#DBEAFE] cursor-pointer"
            >
              <Percent className="h-3.5 w-3.5" aria-hidden="true" />
              Inspect Phase 9.6.1 Promotions UI (QA Fixtures Only)
            </button>
          ) : undefined
        }
      />
    </div>
  );
}

export function DiscountsPage() {
  const { usingDevFixtures } = useAdminStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const canUseQaPreview =
    (import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) &&
    isDevFixtureModeEnabled() &&
    usingDevFixtures;

  const [qaPreviewActive, setQaPreviewActive] = useState(
    () => canUseQaPreview && searchParams.get('preview') === 'qa'
  );

  if (!V1_ADMIN_SCOPE.enableDiscountsCrud && !(canUseQaPreview && qaPreviewActive)) {
    return (
      <PermissionRequired permission="discounts:read">
        <DiscountsDeferredView
          canPreviewQa={canUseQaPreview}
          onOpenQaPreview={() => {
            setQaPreviewActive(true);
            const next = new URLSearchParams(searchParams);
            next.set('preview', 'qa');
            setSearchParams(next, { replace: true });
          }}
        />
      </PermissionRequired>
    );
  }

  return (
    <PermissionRequired permission="discounts:read">
      <DiscountsContent
        isQaOnlyPreview={!V1_ADMIN_SCOPE.enableDiscountsCrud && canUseQaPreview}
        onExitQaPreview={
          !V1_ADMIN_SCOPE.enableDiscountsCrud
            ? () => {
                setQaPreviewActive(false);
                const next = new URLSearchParams(searchParams);
                next.delete('preview');
                setSearchParams(next, { replace: true });
              }
            : undefined
        }
      />
    </PermissionRequired>
  );
}

function DiscountsContent({
  isQaOnlyPreview = false,
  onExitQaPreview,
}: {
  isQaOnlyPreview?: boolean;
  onExitQaPreview?: () => void;
}) {
  const { hasPermission } = useAdminAuth();
  const { usingDevFixtures, discounts, saveDiscount, toggleDiscountActive } = useAdminStore();
  const canWrite = hasPermission('discounts:write');

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'scheduled' | 'expired' | 'paused'>('all');
  const [scopeFilter, setScopeFilter] = useState<'all' | 'collection' | 'product' | 'store'>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | 'percentage' | 'fixed_inr'>('all');
  const [editing, setEditing] = useState<{ offer: DiscountOffer; isNew: boolean } | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return discounts.filter((d) => {
      if (statusFilter !== 'all' && classifyDiscountLifecycle(d) !== statusFilter) return false;
      if (scopeFilter === 'store' && d.scope !== 'all') return false;
      if ((scopeFilter === 'collection' || scopeFilter === 'product') && d.scope !== scopeFilter) {
        return false;
      }
      if (typeFilter !== 'all' && d.type !== typeFilter) return false;
      if (q && !`${d.code} ${d.title} ${d.scope}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [discounts, query, scopeFilter, statusFilter, typeFilter]);

  const handleResetFilters = () => {
    setQuery('');
    setStatusFilter('all');
    setScopeFilter('all');
    setTypeFilter('all');
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      <PageHeader
        eyebrow={isQaOnlyPreview ? 'QA PREVIEW ONLY · PROMOTIONS ENGINE' : 'PROMOTIONS & COUPON ENGINE'}
        title="Discounts & Promotions"
        description="Inspect promotion rules, eligibility scopes, and IST schedules. Final coupon calculation and redemption caps stay backend-authoritative."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {isQaOnlyPreview && onExitQaPreview && (
              <button
                type="button"
                onClick={onExitQaPreview}
                className="min-h-[38px] rounded-lg border border-[#E2E8F0] bg-white px-3.5 text-xs font-semibold text-[#111827] hover:bg-[#F8FAFC] cursor-pointer"
              >
                Return to v1.0 Gate
              </button>
            )}
            {canWrite && (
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
                      startDateIst: '2026-12-22T00:00',
                      endDateIst: '2027-01-15T23:59',
                      usageLimit: 200,
                      usageCount: 0,
                      active: true,
                    },
                  })
                }
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0A84FF] px-3.5 text-xs font-semibold text-white hover:bg-[#006FE0] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Create Offer
              </button>
            )}
          </div>
        }
      />

      {!usingDevFixtures && (
        <InlineFeedback
          tone="warning"
          message="Backend Endpoint Pending: Dedicated coupon CRUD (/api/v1/admin/discounts) is not live yet; rules shown here do not replace server checkout pricing."
        />
      )}

      <div className="flex items-start gap-2.5 rounded-xl border border-[#E2E8F0] bg-white p-3.5 text-xs text-[#475569]">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#0A84FF]" aria-hidden="true" />
        <span>
          <strong className="text-[#111827]">Backend Pricing Authority:</strong> Frontend forms do not
          calculate checkout totals or bypass server redemption limits.
        </span>
      </div>

      {feedback && (
        <InlineFeedback tone="info" message={feedback} onDismiss={() => setFeedback(null)} />
      )}

      <DiscountOverview offers={discounts} />

      <div className="admin-card space-y-3 p-4">
        <FilterChipBar
          ariaLabel="Filter promotions by lifecycle"
          options={[
            { id: 'all', label: 'All Offers', count: discounts.length },
            {
              id: 'active',
              label: 'Active',
              count: discounts.filter((d) => classifyDiscountLifecycle(d) === 'active').length,
            },
            {
              id: 'scheduled',
              label: 'Scheduled',
              count: discounts.filter((d) => classifyDiscountLifecycle(d) === 'scheduled').length,
            },
            {
              id: 'paused',
              label: 'Paused',
              count: discounts.filter((d) => classifyDiscountLifecycle(d) === 'paused').length,
            },
            {
              id: 'expired',
              label: 'Expired',
              count: discounts.filter((d) => classifyDiscountLifecycle(d) === 'expired').length,
            },
          ]}
          value={statusFilter}
          onChange={(id) => setStatusFilter(id as typeof statusFilter)}
        />

        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="md:col-span-6">
            <SearchField
              ariaLabel="Search promotions"
              value={query}
              onChange={setQuery}
              placeholder="Search promo code or title..."
            />
          </div>
          <div className="md:col-span-3">
            <select
              aria-label="Filter by discount scope"
              value={scopeFilter}
              onChange={(e) => setScopeFilter(e.target.value as typeof scopeFilter)}
              className="min-h-[38px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs text-[#111827]"
            >
              <option value="all">Scope: All</option>
              <option value="store">Storewide</option>
              <option value="collection">Collection</option>
              <option value="product">Product</option>
            </select>
          </div>
          <div className="md:col-span-3">
            <select
              aria-label="Filter by discount type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as typeof typeFilter)}
              className="min-h-[38px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs text-[#111827]"
            >
              <option value="all">Type: All</option>
              <option value="percentage">Percentage (%)</option>
              <option value="fixed_inr">Fixed INR</option>
            </select>
          </div>
        </div>
      </div>

      <PromotionDirectory
        offers={filtered}
        canWrite={canWrite}
        onEdit={(offer) => setEditing({ offer: { ...offer }, isNew: false })}
        onToggleActive={(offer) => {
          toggleDiscountActive(offer.id, !offer.active);
          setFeedback(
            `${offer.active ? 'Paused' : 'Resumed'} "${offer.code}" in session preview only (backend /admin/discounts pending).`
          );
        }}
        onResetFilters={handleResetFilters}
      />

      {editing && (
        <DiscountEditorDrawer
          initial={editing.offer}
          isNew={editing.isNew}
          onClose={() => setEditing(null)}
          onSave={(offer, isNew) => {
            saveDiscount(offer, isNew);
            setEditing(null);
            setFeedback(
              `Saved "${offer.code}" in session preview only (/api/v1/admin/discounts pending backend).`
            );
          }}
        />
      )}
    </div>
  );
}
