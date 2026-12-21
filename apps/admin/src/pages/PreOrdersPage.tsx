import { useMemo, useState } from 'react';
import { Plus, RefreshCcw, ShieldAlert } from 'lucide-react';
import { PageHeader, PermissionRequired } from '@/components/common/AdminPrimitives';
import {
  ConfirmationDialog,
  FilterChipBar,
  InlineFeedback,
  ModuleLoadingSkeleton,
  ModuleUnavailableState,
  SearchField,
} from '@/components/common/CommercePrimitives';
import { PreOrderDetailDrawer } from '@/components/preorders/PreOrderDetailDrawer';
import { PreOrderDirectory } from '@/components/preorders/PreOrderDirectory';
import { PreOrderEditorDrawer } from '@/components/preorders/PreOrderEditorDrawer';
import { PreOrderKpiCards } from '@/components/preorders/PreOrderKpiCards';
import {
  PREORDER_STATUSES,
  type PreOrderSortOption,
  computePreOrderMetrics,
  filterAndSortPreOrders,
} from '@/components/preorders/preOrderHelpers';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { useAdminStore } from '@/context/AdminStoreContext';
import type { PreOrderCampaign, PreOrderStatus } from '@/types/admin';

export function PreOrdersPage() {
  return (
    <PermissionRequired permission="preorders:read">
      <PreOrdersContent />
    </PermissionRequired>
  );
}

export function PreOrdersContent() {
  const { hasPermission } = useAdminAuth();
  const {
    usingDevFixtures,
    loadingLiveModules,
    liveSyncError,
    refreshLiveModules,
    preOrders,
    products,
    savePreOrder,
    setPreOrderStatus,
    togglePreOrderEnabled,
    loadPreOrderCustomers,
  } = useAdminStore();

  const canWrite = hasPermission('preorders:write');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | PreOrderStatus>('all');
  const [enabledFilter, setEnabledFilter] = useState<'all' | 'enabled' | 'disabled'>('all');
  const [sort, setSort] = useState<PreOrderSortOption>('openDateDesc');

  const [detailId, setDetailId] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ campaign: PreOrderCampaign; isNew: boolean } | null>(
    null
  );
  const [pendingAction, setPendingAction] = useState<
    | { kind: 'status'; campaign: PreOrderCampaign; nextStatus: PreOrderStatus }
    | { kind: 'toggle'; campaign: PreOrderCampaign; nextEnabled: boolean }
    | null
  >(null);

  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);

  const metrics = useMemo(() => computePreOrderMetrics(preOrders), [preOrders]);
  const filtered = useMemo(
    () => filterAndSortPreOrders(preOrders, { query, status: statusFilter, enabledFilter, sort }),
    [enabledFilter, preOrders, query, sort, statusFilter]
  );

  const detailCampaign = useMemo(
    () => (detailId ? preOrders.find((p) => p.id === detailId) ?? null : null),
    [detailId, preOrders]
  );

  const liveUnavailable =
    !usingDevFixtures && !loadingLiveModules && Boolean(liveSyncError) && preOrders.length === 0;

  const handleResetFilters = () => {
    setQuery('');
    setStatusFilter('all');
    setEnabledFilter('all');
    setSort('openDateDesc');
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      <PageHeader
        eyebrow="FUTURE DROPS & ALLOCATION"
        title="Pre-Order Management"
        description="Operate pre-order production batches separately from ready warehouse inventory across all 8 authoritative backend states."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canWrite && (
              <button
                type="button"
                onClick={() => {
                  setModalError(null);
                  setEditing({
                    isNew: true,
                    campaign: {
                      id: `pre-${Date.now()}`,
                      productId: products[0]?.id ?? null,
                      productName: products[0]?.name ? `${products[0].name} — Pre-Order Batch` : '',
                      skuPrefix: products[0]?.skuPrefix ? `${products[0].skuPrefix}-PRE` : 'VDY-PRE-01',
                      isNewDraft: false,
                      imageUrl: '',
                      preOrderPriceInr:
                        products[0]?.salePriceInr ?? products[0]?.regularPriceInr ?? 14990,
                      openDateIst: '2026-12-22T10:00',
                      closeDateIst: '2027-01-05T23:59',
                      estimatedDispatchDateIst: '2027-01-20',
                      maxQuantityLimit: 50,
                      reservedQty: 0,
                      fulfilledQty: 0,
                      pendingQty: 0,
                      enabled: true,
                      status: 'Draft',
                      notes: '',
                    },
                  });
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0A84FF] px-3.5 text-xs font-semibold text-white hover:bg-[#006FE0] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Create Pre-Order
              </button>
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
          message="DEVELOPMENT PREVIEW DATA: Showing isolated pre-order fixtures. Live pre-order mutations run against /api/v1/admin/pre-orders."
        />
      )}

      <div className="flex items-start gap-2.5 rounded-xl border border-[#E2E8F0] bg-white p-3.5 text-xs text-[#475569]">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#0A84FF]" aria-hidden="true" />
        <span>
          <strong className="text-[#111827]">Stock & Revenue Isolation:</strong> Pre-order quotas do
          not deduct ready warehouse SKU inventory, and nominal book values do not substitute for
          authoritative captured payments.
        </span>
      </div>

      {liveSyncError && !liveUnavailable && <InlineFeedback tone="warning" message={liveSyncError} />}
      {feedback && (
        <InlineFeedback
          tone={feedback.tone}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      )}

      {loadingLiveModules && preOrders.length === 0 ? (
        <ModuleLoadingSkeleton rows={5} />
      ) : liveUnavailable ? (
        <ModuleUnavailableState
          title="Pre-Order Ledger Unavailable"
          message={liveSyncError || 'Unable to load /api/v1/admin/pre-orders.'}
          onRetry={() => void refreshLiveModules()}
        />
      ) : (
        <>
          <PreOrderKpiCards metrics={metrics} />

          <div className="admin-card space-y-3 p-4">
            <FilterChipBar
              ariaLabel="Filter pre-orders by status"
              options={[
                { id: 'all', label: 'All States', count: preOrders.length },
                ...PREORDER_STATUSES.map((st) => ({
                  id: st,
                  label: st,
                  count: preOrders.filter((p) => p.status === st).length,
                })),
              ]}
              value={statusFilter}
              onChange={(id) => setStatusFilter(id as typeof statusFilter)}
            />

            <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
              <div className="md:col-span-6">
                <SearchField
                  ariaLabel="Search pre-order campaigns"
                  value={query}
                  onChange={setQuery}
                  placeholder="Search pre-order title, SKU prefix, or ID..."
                />
              </div>
              <div className="md:col-span-3">
                <select
                  aria-label="Filter by activation"
                  value={enabledFilter}
                  onChange={(e) => setEnabledFilter(e.target.value as typeof enabledFilter)}
                  className="min-h-[38px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs text-[#111827]"
                >
                  <option value="all">Activation: All</option>
                  <option value="enabled">Enabled Only</option>
                  <option value="disabled">Disabled Only</option>
                </select>
              </div>
              <div className="md:col-span-3">
                <select
                  aria-label="Sort pre-orders"
                  value={sort}
                  onChange={(e) => setSort(e.target.value as PreOrderSortOption)}
                  className="min-h-[38px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs text-[#111827]"
                >
                  <option value="openDateDesc">Sort: Latest Open IST</option>
                  <option value="reservedDesc">Sort: Highest Reserved</option>
                  <option value="priceDesc">Sort: Highest Price</option>
                  <option value="title">Sort: Title (A-Z)</option>
                </select>
              </div>
            </div>
          </div>

          <PreOrderDirectory
            preOrders={filtered}
            canWrite={canWrite}
            onInspect={(c) => setDetailId(c.id)}
            onEdit={(c) => {
              setModalError(null);
              setEditing({ campaign: { ...c }, isNew: false });
            }}
            onRequestStatusChange={(campaign, nextStatus) => {
              setModalError(null);
              setPendingAction({ kind: 'status', campaign, nextStatus });
            }}
            onRequestToggleEnabled={(campaign, nextEnabled) => {
              setModalError(null);
              setPendingAction({ kind: 'toggle', campaign, nextEnabled });
            }}
            onResetFilters={handleResetFilters}
          />
        </>
      )}

      {detailCampaign && (
        <PreOrderDetailDrawer
          campaign={detailCampaign}
          canWrite={canWrite}
          loadCustomers={loadPreOrderCustomers}
          onClose={() => setDetailId(null)}
          onEdit={(c) => {
            setModalError(null);
            setEditing({ campaign: { ...c }, isNew: false });
          }}
        />
      )}

      {editing && (
        <PreOrderEditorDrawer
          initial={editing.campaign}
          isNew={editing.isNew}
          products={products}
          submitting={submitting}
          errorMessage={modalError}
          onClose={() => setEditing(null)}
          onSave={async (campaign, isNew) => {
            setSubmitting(true);
            setModalError(null);
            try {
              await savePreOrder(campaign, isNew);
              setEditing(null);
              setFeedback({
                tone: 'success',
                message: `${isNew ? 'Created' : 'Updated'} pre-order "${campaign.productName}".`,
              });
            } catch (err) {
              setModalError(err instanceof Error ? err.message : 'Pre-order save failed.');
            } finally {
              setSubmitting(false);
            }
          }}
        />
      )}

      <ConfirmationDialog
        open={Boolean(pendingAction)}
        title={
          pendingAction?.kind === 'status'
            ? `Change status to "${pendingAction.nextStatus}"?`
            : pendingAction?.nextEnabled
              ? `Activate pre-order "${pendingAction.campaign.productName}"?`
              : `Deactivate pre-order "${pendingAction?.campaign.productName ?? ''}"?`
        }
        description={
          pendingAction?.kind === 'status'
            ? `Submits PATCH /api/v1/admin/pre-orders/${pendingAction.campaign.id} ({ status: "${pendingAction.nextStatus}" }) and refreshes authoritative allocation records.`
            : pendingAction?.nextEnabled
              ? `Calls POST /api/v1/admin/pre-orders/${pendingAction.campaign.id}/activate.`
              : `Calls POST /api/v1/admin/pre-orders/${pendingAction?.campaign.id}/deactivate.`
        }
        confirmLabel={
          pendingAction?.kind === 'status'
            ? 'Confirm Status Update'
            : pendingAction?.nextEnabled
              ? 'Confirm Activation'
              : 'Confirm Deactivation'
        }
        tone={
          pendingAction?.kind === 'toggle' && !pendingAction.nextEnabled ? 'danger' : 'primary'
        }
        busy={submitting}
        errorMessage={modalError}
        onCancel={() => !submitting && setPendingAction(null)}
        onConfirm={async () => {
          if (!pendingAction || submitting) return;
          setSubmitting(true);
          setModalError(null);
          try {
            if (pendingAction.kind === 'status') {
              await setPreOrderStatus(pendingAction.campaign.id, pendingAction.nextStatus);
              setFeedback({
                tone: 'success',
                message: `Updated status of "${pendingAction.campaign.productName}" to ${pendingAction.nextStatus}.`,
              });
            } else {
              await togglePreOrderEnabled(pendingAction.campaign.id, pendingAction.nextEnabled);
              setFeedback({
                tone: 'success',
                message: `${pendingAction.nextEnabled ? 'Activated' : 'Deactivated'} "${pendingAction.campaign.productName}".`,
              });
            }
            setPendingAction(null);
          } catch (err) {
            setModalError(err instanceof Error ? err.message : 'Pre-order action failed.');
          } finally {
            setSubmitting(false);
          }
        }}
      />
    </div>
  );
}
