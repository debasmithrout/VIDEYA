import { useDraftWarning } from './CustomizationPage';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2, Eye, LayoutTemplate, Lock, RotateCcw, Save } from 'lucide-react';
import {
  EmptyState,
  PageHeader,
  PermissionRequired,
  StatusBadge,
} from '@/components/common/AdminPrimitives';
import { ConfirmationDialog, InlineFeedback } from '@/components/common/CommercePrimitives';
import { CampaignPreview } from '@/components/homepage/CampaignPreview';
import { HomepageContentEditor } from '@/components/homepage/HomepageContentEditor';
import {
  HomepageSectionNavigation,
  type HomepageEditorSectionId,
} from '@/components/homepage/HomepageSectionNavigation';
import { V1_ADMIN_SCOPE } from '@/config/v1Scope';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { useAdminStore } from '@/context/AdminStoreContext';
import { isDevFixtureModeEnabled } from '@/services/adminApiClient';
import {
  syncHomepageSchemaToBackend,
  validateCampaignWindow,
} from '@/services/campaignAdminService';
import type { HomepageContentSchema } from '@/types/admin';

export function HomepageEditorDeferredView({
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
        title="Homepage Visual Editor"
        description="Backend-driven Homepage CMS schema publishing (/api/v1/homepage & /api/v1/admin/homepage) is deferred to VIDEYA v1.1 so the Customer storefront preserves its locked AFTER DARK & 3D Runway composition."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge label="v1.0 Locked Storefront" tone="warning" />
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
          Locked Storefront Sections (v1.0 Mandatory Sequence)
        </div>
        <p className="leading-relaxed text-[#475569]">
          Sections 1–4 remain fixed cleanly in sequence:{' '}
          <code className="font-mono">HeroBannerBand</code> →{' '}
          <code className="font-mono">LookbookStudio</code> →{' '}
          <code className="font-mono">DealsPedestalStrip</code> →{' '}
          <code className="font-mono">FlipWindowDeck</code>. Customer source code is untouched.
        </p>
      </div>

      <EmptyState
        title="Homepage CMS Deferred to v1.1"
        message="Enable VITE_ENABLE_V1_1_FEATURES=true once backend /api/v1/admin/homepage endpoints are ready, or inspect in QA fixture preview."
        action={
          canPreviewQa && onOpenQaPreview ? (
            <button
              type="button"
              onClick={onOpenQaPreview}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#0A84FF] bg-[#EFF6FF] px-4 text-xs font-semibold text-[#0A84FF] hover:bg-[#DBEAFE] cursor-pointer"
            >
              <LayoutTemplate className="h-3.5 w-3.5" aria-hidden="true" />
              Inspect Phase 9.6.1 Homepage Studio (QA Fixtures Only)
            </button>
          ) : undefined
        }
      />
    </div>
  );
}

export function HomepageEditorPage() {
  const { usingDevFixtures } = useAdminStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const canUseQaPreview =
    (import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) &&
    isDevFixtureModeEnabled() &&
    usingDevFixtures;

  const [qaPreviewActive, setQaPreviewActive] = useState(
    () => canUseQaPreview && searchParams.get('preview') === 'qa'
  );

  if (!V1_ADMIN_SCOPE.enableHomepageCms && !(canUseQaPreview && qaPreviewActive)) {
    return (
      <PermissionRequired permission="homepage:read">
        <HomepageEditorDeferredView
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
    <PermissionRequired permission="homepage:read">
      <HomepageEditorContent
        isQaOnlyPreview={!V1_ADMIN_SCOPE.enableHomepageCms && canUseQaPreview}
        onExitQaPreview={
          !V1_ADMIN_SCOPE.enableHomepageCms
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

function HomepageEditorContent({
  isQaOnlyPreview = false,
  onExitQaPreview,
}: {
  isQaOnlyPreview?: boolean;
  onExitQaPreview?: () => void;
}) {
  const { hasPermission } = useAdminAuth();
  const {
    usingDevFixtures,
    homepageSchema,
    products,
    saveHomepageDraft,
    publishHomepageSchema,
  } = useAdminStore();

  const canWrite = hasPermission('homepage:write');
  const [draft, setDraft] = useState<HomepageContentSchema>(() =>
    JSON.parse(JSON.stringify(homepageSchema))
  );
  const [activeSection, setActiveSection] = useState<HomepageEditorSectionId>('hero');
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(
    () => draft.campaigns?.[0]?.id ?? null
  );
  const [confirmPublishOpen, setConfirmPublishOpen] = useState(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'warning' | 'error' | 'info';
    message: string;
  } | null>(null);

  const isDirty = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(homepageSchema),
    [draft, homepageSchema]
  );

  useDraftWarning(isDirty);
  const activeCampaign = useMemo(
    () =>
      (draft.campaigns ?? []).find((c) => c.id === selectedCampaignId) ??
      draft.campaigns?.[0] ??
      null,
    [draft.campaigns, selectedCampaignId]
  );

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      <PageHeader
        eyebrow={isQaOnlyPreview ? 'QA PREVIEW ONLY · EDITORIAL CMS STUDIO' : 'EDITORIAL CMS STUDIO'}
        title="Homepage & Campaign Studio"
        description="Configure HeroBannerBand copy, campaign slides, promotional strip, and mandatory storefront references without touching Customer source code."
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
              <>
                <button
                  type="button"
                  disabled={!isDirty || busy}
                  onClick={() => setConfirmDiscardOpen(true)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 text-xs font-semibold text-[#111827] hover:bg-[#F8FAFC] disabled:opacity-50 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Discard
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      saveHomepageDraft(draft);
                      const res = await syncHomepageSchemaToBackend('draft', draft);
                      setFeedback({
                        tone: res.ok ? 'info' : 'warning',
                        message: res.message,
                      });
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#101820] px-3.5 text-xs font-semibold text-white hover:bg-[#1E293B] disabled:opacity-50 cursor-pointer"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  Save Draft
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    const invalidMsg = (draft.campaigns ?? [])
                      .map((c) => validateCampaignWindow(c))
                      .find(Boolean);
                    if (invalidMsg) {
                      setFeedback({
                        tone: 'error',
                        message: `Campaign validation error: ${invalidMsg}`,
                      });
                      return;
                    }
                    setConfirmPublishOpen(true);
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0A84FF] px-3.5 text-xs font-semibold text-white hover:bg-[#006FE0] disabled:opacity-50 cursor-pointer"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {isQaOnlyPreview ? 'Publish (QA Session)' : 'Publish Schema'}
                </button>
              </>
            )}
          </div>
        }
      />

      {!usingDevFixtures && (
        <InlineFeedback
          tone="warning"
          message="Backend Endpoint Pending: /api/v1/admin/homepage draft/publish persistence awaits backend delivery; preview changes remain local session drafts only."
        />
      )}

      {isDirty && (
        <InlineFeedback
          tone="warning"
          message="Unsaved draft edits present in Homepage Studio."
        />
      )}

      {feedback && (
        <InlineFeedback
          tone={feedback.tone}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12 xl:items-start">
        <div className="xl:col-span-3">
          <HomepageSectionNavigation
            activeSection={activeSection}
            onSelect={setActiveSection}
            campaignCount={(draft.campaigns ?? []).length}
          />
        </div>

        <div className="xl:col-span-5">
          <CampaignPreview
            schema={draft}
            activeCampaign={activeCampaign}
            isQaOnlyPreview={isQaOnlyPreview}
          />
        </div>

        <div className="xl:col-span-4">
          <HomepageContentEditor
            activeSection={activeSection}
            draft={draft}
            products={products}
            canWrite={canWrite}
            selectedCampaignId={selectedCampaignId}
            onSelectCampaign={setSelectedCampaignId}
            onChangeDraft={setDraft}
          />
        </div>
      </div>

      <ConfirmationDialog
        open={confirmPublishOpen}
        title={isQaOnlyPreview ? 'Mark schema published in QA session?' : 'Publish homepage campaign schema?'}
        description={
          isQaOnlyPreview
            ? 'Updates the isolated QA fixture schema only. No live customer storefront or backend database state is modified.'
            : 'Submits schema to POST /api/v1/admin/homepage/publish (requires backend route active).'
        }
        confirmLabel={busy ? 'Publishing...' : 'Confirm Publish'}
        tone="primary"
        busy={busy}
        onCancel={() => !busy && setConfirmPublishOpen(false)}
        onConfirm={async () => {
          setBusy(true);
          try {
            publishHomepageSchema(draft);
            const res = await syncHomepageSchemaToBackend('publish', {
              ...draft,
              status: 'published',
            });
            setFeedback({
              tone: res.ok ? 'success' : 'warning',
              message: res.message,
            });
            setConfirmPublishOpen(false);
          } finally {
            setBusy(false);
          }
        }}
      />

      <ConfirmationDialog
        open={confirmDiscardOpen}
        title="Discard unsaved Homepage Studio edits?"
        description="Pending changes to hero copy, campaign slides, and promotional strip will revert."
        confirmLabel="Discard"
        tone="danger"
        onCancel={() => setConfirmDiscardOpen(false)}
        onConfirm={() => {
          setDraft(JSON.parse(JSON.stringify(homepageSchema)));
          setConfirmDiscardOpen(false);
        }}
      />
    </div>
  );
}
