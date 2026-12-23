import { useMemo, useState } from 'react';
import { Calendar, Plus, RefreshCcw, ShieldAlert } from 'lucide-react';
import { PageHeader, PermissionRequired, StatusBadge } from '@/components/common/AdminPrimitives';
import {
  ConfirmationDialog,
  FilterChipBar,
  InlineFeedback,
  ModuleLoadingSkeleton,
  ModuleUnavailableState,
  SearchField,
} from '@/components/common/CommercePrimitives';
import { CollectionDetailDrawer } from '@/components/collections/CollectionDetailDrawer';
import { CollectionDirectory } from '@/components/collections/CollectionDirectory';
import { CollectionEditorDrawer } from '@/components/collections/CollectionEditorDrawer';
import { CollectionKpiCards } from '@/components/collections/CollectionKpiCards';
import {
  type CollectionSortOption,
  computeCollectionMetrics,
  computeDropMetrics,
  filterAndSortCollections,
} from '@/components/collections/merchandisingHelpers';
import { DropEditorDrawer } from '@/components/drops/DropEditorDrawer';
import { DropOverview } from '@/components/drops/DropOverview';
import { ReleaseTimeline } from '@/components/drops/ReleaseTimeline';
import { V1_ADMIN_SCOPE } from '@/config/v1Scope';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { useAdminStore } from '@/context/AdminStoreContext';
import type { AdminCollection, DropScheduleItem } from '@/types/admin';

export function CollectionsDropsPage() {
  return (
    <PermissionRequired permission="collections:read">
      <CollectionsDropsContent />
    </PermissionRequired>
  );
}

export function CollectionsDropsContent() {
  const { hasPermission } = useAdminAuth();
  const {
    usingDevFixtures,
    loadingLiveModules,
    liveSyncError,
    refreshLiveModules,
    collections,
    drops,
    lookbookOutfits,
    products,
    saveCollection,
    toggleCollectionPublished,
    saveDrop,
    evaluateDropSchedule,
  } = useAdminStore();

  const canWrite = hasPermission('collections:write');
  const [tab, setTab] = useState<'collections' | 'drops' | 'lookbook'>('collections');
  const [query, setQuery] = useState('');
  const [publicationFilter, setPublicationFilter] = useState<
    'all' | 'published' | 'draft' | 'scheduled'
  >('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sort, setSort] = useState<CollectionSortOption>('sortOrder');

  const [detailColId, setDetailColId] = useState<string | null>(null);
  const [editingCol, setEditingCol] = useState<{ col: AdminCollection; isNew: boolean } | null>(
    null
  );
  const [editingDrop, setEditingDrop] = useState<{ drop: DropScheduleItem; isNew: boolean } | null>(
    null
  );
  const [confirmPublish, setConfirmPublish] = useState<{
    col: AdminCollection;
    nextPublished: boolean;
  } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [evaluatingId, setEvaluatingId] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error' | 'info'; message: string } | null>(
    null
  );

  const collectionMetrics = useMemo(() => computeCollectionMetrics(collections), [collections]);
  const dropMetrics = useMemo(() => computeDropMetrics(drops), [drops]);

  const categories = useMemo(
    () => Array.from(new Set(products.map((p) => p.category))).sort((a, b) => a.localeCompare(b)),
    [products]
  );

  const filteredCollections = useMemo(
    () =>
      filterAndSortCollections(collections, products, {
        query,
        publication: publicationFilter,
        category: categoryFilter,
        sort,
      }),
    [categoryFilter, collections, products, publicationFilter, query, sort]
  );

  const detailCol = useMemo(
    () => (detailColId ? collections.find((c) => c.id === detailColId) ?? null : null),
    [collections, detailColId]
  );

  const liveUnavailable =
    !usingDevFixtures &&
    !loadingLiveModules &&
    Boolean(liveSyncError) &&
    collections.length === 0 &&
    drops.length === 0;

  const handleResetFilters = () => {
    setQuery('');
    setPublicationFilter('all');
    setCategoryFilter('all');
    setSort('sortOrder');
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      <PageHeader
        eyebrow="MERCHANDISING & IST SCHEDULER"
        title="Collections & Drop Scheduler"
        description="Curate editorial collections, product association ordering (`PUT /admin/collections/:id/products`), publication state, and sequential IST drop windows."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canWrite && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setModalError(null);
                    setEditingCol({
                      isNew: true,
                      col: {
                        id: `col-${Date.now()}`,
                        slug: `collection-${Date.now()}`,
                        title: '',
                        description: '',
                        coverImageUrl: '',
                        productIds: [],
                        sortOrder: collections.length + 1,
                        published: false,
                        launchDateIst: '2026-12-22T11:00',
                        closingDateIst: null,
                      },
                    });
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0A84FF] px-3.5 text-xs font-semibold text-white hover:bg-[#006FE0] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  New Collection
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setModalError(null);
                    setEditingDrop({
                      isNew: true,
                      drop: {
                        id: `drp-${Date.now()}`,
                        code: `RELEASE 0${drops.length + 4}`,
                        title: '',
                        phase: 'upcoming',
                        launchDateIst: '2026-12-24T12:00',
                        endDateIst: '2027-01-10T23:59',
                        campaignBannerUrl: '',
                        productIds: [],
                        preOrderEnabled: true,
                        autoPublishBlockedReason:
                          'Awaiting authoritative backend evaluate-schedule confirmation.',
                      },
                    });
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 text-xs font-semibold text-[#111827] hover:bg-[#F8FAFC] cursor-pointer"
                >
                  <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                  Schedule Drop
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => void refreshLiveModules()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#101820] px-3.5 text-xs font-semibold text-white hover:bg-[#1E293B] cursor-pointer"
            >
              <RefreshCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Refresh
            </button>
          </div>
        }
      />

      {usingDevFixtures && (
        <InlineFeedback
          tone="info"
          message="DEVELOPMENT PREVIEW DATA: Isolated Merchandising fixtures loaded. Live collection/drop mutations require authenticated write access to /api/v1/admin/collections & /admin/drops."
        />
      )}

      {liveSyncError && !liveUnavailable && <InlineFeedback tone="warning" message={liveSyncError} />}
      {feedback && (
        <InlineFeedback
          tone={feedback.tone}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      )}

      <div className="flex flex-wrap items-center gap-2 border-b border-[#E2E8F0] pb-3">
        <button
          type="button"
          onClick={() => setTab('collections')}
          className={`min-h-[38px] rounded-lg px-4 text-xs font-semibold transition-colors cursor-pointer ${
            tab === 'collections'
              ? 'bg-[#101820] text-white'
              : 'border border-[#E2E8F0] bg-white text-[#475569] hover:text-[#111827]'
          }`}
        >
          Collections ({collections.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('drops')}
          className={`min-h-[38px] rounded-lg px-4 text-xs font-semibold transition-colors cursor-pointer ${
            tab === 'drops'
              ? 'bg-[#0A84FF] text-white'
              : 'border border-[#E2E8F0] bg-white text-[#475569] hover:text-[#111827]'
          }`}
        >
          Drop Scheduler IST ({drops.length})
        </button>
        {V1_ADMIN_SCOPE.enableLookbookCms && (
          <button
            type="button"
            onClick={() => setTab('lookbook')}
            className={`min-h-[38px] rounded-lg px-4 text-xs font-semibold transition-colors cursor-pointer ${
              tab === 'lookbook'
                ? 'bg-[#101820] text-white'
                : 'border border-[#E2E8F0] bg-white text-[#475569] hover:text-[#111827]'
            }`}
          >
            Editorial Looks ({lookbookOutfits.length})
          </button>
        )}
      </div>

      {loadingLiveModules && collections.length === 0 && drops.length === 0 ? (
        <ModuleLoadingSkeleton rows={5} />
      ) : liveUnavailable ? (
        <ModuleUnavailableState
          title="Merchandising Module Unavailable"
          message={liveSyncError || 'Unable to load /api/v1/admin/collections and /admin/drops.'}
          onRetry={() => void refreshLiveModules()}
        />
      ) : tab === 'collections' || (!V1_ADMIN_SCOPE.enableLookbookCms && tab === 'lookbook') ? (
        <div className="space-y-5">
          <CollectionKpiCards metrics={collectionMetrics} unavailable={Boolean(liveSyncError && collections.length === 0)} />

          <div className="admin-card space-y-3 p-4">
            <FilterChipBar
              ariaLabel="Filter collections by publication status"
              options={[
                { id: 'all', label: 'All Collections', count: collections.length },
                { id: 'published', label: 'Published', count: collectionMetrics.publishedCollections },
                { id: 'draft', label: 'Drafts', count: collectionMetrics.draftCollections },
                { id: 'scheduled', label: 'Scheduled IST', count: collectionMetrics.scheduledCollections },
              ]}
              value={publicationFilter}
              onChange={(id) => setPublicationFilter(id as typeof publicationFilter)}
            />

            <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
              <div className="md:col-span-6">
                <SearchField
                  ariaLabel="Search collections"
                  value={query}
                  onChange={setQuery}
                  placeholder="Search collection title, slug, or description..."
                />
              </div>
              <div className="md:col-span-3">
                <select
                  aria-label="Filter by product category"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="min-h-[38px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs text-[#111827]"
                >
                  <option value="all">All Categories</option>
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      Category: {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-3">
                <select
                  aria-label="Sort collections"
                  value={sort}
                  onChange={(e) => setSort(e.target.value as CollectionSortOption)}
                  className="min-h-[38px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs text-[#111827]"
                >
                  <option value="sortOrder">Sort: Display Order</option>
                  <option value="title">Sort: Title (A-Z)</option>
                  <option value="productsCount">Sort: SKU Count</option>
                  <option value="launchDate">Sort: Latest IST Launch</option>
                </select>
              </div>
            </div>
          </div>

          <CollectionDirectory
            collections={filteredCollections}
            canWrite={canWrite}
            onInspect={(col) => setDetailColId(col.id)}
            onEdit={(col) => {
              setModalError(null);
              setEditingCol({ col: { ...col, productIds: [...col.productIds] }, isNew: false });
            }}
            onTogglePublish={(col, nextPublished) => {
              setModalError(null);
              setConfirmPublish({ col, nextPublished });
            }}
            onResetFilters={handleResetFilters}
          />
        </div>
      ) : tab === 'drops' ? (
        <div className="space-y-5">
          <div className="flex items-start gap-2.5 rounded-xl border border-[#E2E8F0] bg-white p-3.5 text-xs text-[#475569]">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#0A84FF]" aria-hidden="true" />
            <span>
              <strong className="text-[#111827]">Sequential Schedule Safety:</strong> Drops never
              auto-publish on the client when local clocks reach zero. State transitions occur only
              through backend schedule evaluation (`POST /api/v1/admin/drops/:id/evaluate-schedule`).
            </span>
          </div>

          <DropOverview metrics={dropMetrics} unavailable={Boolean(liveSyncError && drops.length === 0)} />

          <ReleaseTimeline
            drops={drops}
            products={products}
            canWrite={canWrite}
            evaluatingId={evaluatingId}
            onEditDrop={(drop) => {
              setModalError(null);
              setEditingDrop({ drop: { ...drop, productIds: [...drop.productIds] }, isNew: false });
            }}
            onEvaluateSchedule={async (drop) => {
              setEvaluatingId(drop.id);
              try {
                await evaluateDropSchedule(drop.id);
                setFeedback({
                  tone: 'success',
                  message: `Evaluated schedule state for ${drop.code} (${drop.title}).`,
                });
              } catch (err) {
                setFeedback({
                  tone: 'error',
                  message: err instanceof Error ? err.message : 'Unable to evaluate drop schedule.',
                });
              } finally {
                setEvaluatingId(null);
              }
            }}
          />
        </div>
      ) : (
        <div className="admin-card space-y-3 p-5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[#111827]">
              v1.1 Editorial Lookbook Curation Preview
            </h2>
            <StatusBadge label="v1.1 Gate Active" tone="warning" />
          </div>
          <p className="text-[#64748B]">
            Lookbook CMS endpoints are deferred to v1.1 (`VITE_ENABLE_V1_1_FEATURES=true`). Loaded
            session looks: {lookbookOutfits.length}.
          </p>
        </div>
      )}

      {detailCol && (
        <CollectionDetailDrawer
          collection={detailCol}
          products={products}
          canWrite={canWrite}
          onClose={() => setDetailColId(null)}
          onEdit={(col) => {
            setModalError(null);
            setEditingCol({ col: { ...col, productIds: [...col.productIds] }, isNew: false });
          }}
          onTogglePublish={(col, nextPublished) => {
            setModalError(null);
            setConfirmPublish({ col, nextPublished });
          }}
        />
      )}

      {editingCol && (
        <CollectionEditorDrawer
          initial={editingCol.col}
          isNew={editingCol.isNew}
          products={products}
          submitting={submitting}
          errorMessage={modalError}
          onClose={() => setEditingCol(null)}
          onSave={async (col, isNew) => {
            setSubmitting(true);
            setModalError(null);
            try {
              await saveCollection(col, isNew);
              setEditingCol(null);
              setFeedback({
                tone: 'success',
                message: `Saved collection "${col.title}" (${col.productIds.length} linked products).`,
              });
            } catch (err) {
              setModalError(err instanceof Error ? err.message : 'Unable to save collection.');
            } finally {
              setSubmitting(false);
            }
          }}
        />
      )}

      {editingDrop && (
        <DropEditorDrawer
          initial={editingDrop.drop}
          isNew={editingDrop.isNew}
          products={products}
          submitting={submitting}
          errorMessage={modalError}
          onClose={() => setEditingDrop(null)}
          onSave={async (drop, isNew) => {
            setSubmitting(true);
            setModalError(null);
            try {
              await saveDrop(drop, isNew);
              setEditingDrop(null);
              setFeedback({
                tone: 'success',
                message: `Saved release window "${drop.code} — ${drop.title}".`,
              });
            } catch (err) {
              setModalError(err instanceof Error ? err.message : 'Unable to save drop schedule.');
            } finally {
              setSubmitting(false);
            }
          }}
        />
      )}

      <ConfirmationDialog
        open={Boolean(confirmPublish)}
        title={
          confirmPublish?.nextPublished
            ? `Publish "${confirmPublish.col.title}"?`
            : `Archive / Unpublish "${confirmPublish?.col.title ?? ''}"?`
        }
        description={
          confirmPublish?.nextPublished
            ? `Activates public visibility via POST /api/v1/admin/collections/${confirmPublish.col.id}/activate.`
            : `Removes public storefront visibility via POST /api/v1/admin/collections/${confirmPublish?.col.id}/archive.`
        }
        confirmLabel={confirmPublish?.nextPublished ? 'Confirm Publish' : 'Confirm Archive'}
        tone={confirmPublish?.nextPublished ? 'primary' : 'danger'}
        busy={submitting}
        errorMessage={modalError}
        onCancel={() => !submitting && setConfirmPublish(null)}
        onConfirm={async () => {
          if (!confirmPublish || submitting) return;
          setSubmitting(true);
          setModalError(null);
          try {
            await toggleCollectionPublished(
              confirmPublish.col.id,
              confirmPublish.nextPublished
            );
            setFeedback({
              tone: 'success',
              message: `${confirmPublish.nextPublished ? 'Published' : 'Archived'} "${confirmPublish.col.title}".`,
            });
            setConfirmPublish(null);
          } catch (err) {
            setModalError(
              err instanceof Error ? err.message : 'Collection visibility update failed.'
            );
          } finally {
            setSubmitting(false);
          }
        }}
      />
    </div>
  );
}
