import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Award, BellRing, Eye, Info, RefreshCw, ShieldAlert, ShieldCheck, Users } from 'lucide-react';
import {
  EmptyState,
  PageHeader,
  PermissionRequired,
  StatusBadge,
} from '@/components/common/AdminPrimitives';
import { InlineFeedback } from '@/components/common/CommercePrimitives';
import { CustomerDetailDrawer } from '@/components/customers/CustomerDetailDrawer';
import { CustomerDirectoryTable } from '@/components/customers/CustomerDirectoryTable';
import { CustomerGrowthChart } from '@/components/customers/CustomerGrowthChart';
import { CustomerKpiCards } from '@/components/customers/CustomerKpiCards';
import { CustomerSegmentationChart } from '@/components/customers/CustomerSegmentationChart';
import { NotificationComposerPanel } from '@/components/customers/NotificationComposerPanel';
import {
  type CustomerFilterCriteria,
  computeCustomerOverviewKpis,
  filterAndSortCustomers,
} from '@/components/customers/customerDisplayHelpers';
import { LoyaltyOverview } from '@/components/loyalty/LoyaltyOverview';
import { V1_ADMIN_SCOPE } from '@/config/v1Scope';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { useAdminStore } from '@/context/AdminStoreContext';
import { isDevFixtureModeEnabled } from '@/services/adminApiClient';
import { fetchAdminCustomers, formatCustomerApiError } from '@/services/adminCustomersService';
import type { AdminCustomer } from '@/types/admin';

export type CustomerWorkspaceTab = 'intelligence' | 'loyalty';

const DEFAULT_FILTER_CRITERIA: CustomerFilterCriteria = {
  query: '',
  accountStatus: 'all',
  loyaltyTier: 'all',
  purchaseCadence: 'all',
  dateFrom: '',
  dateTo: '',
  sort: 'highest_spend',
};

export function CustomersDeferredView({
  canPreviewQa = false,
  onOpenQaPreview,
}: {
  canPreviewQa?: boolean;
  onOpenQaPreview?: () => void;
}) {
  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="VIDEYA V1.1 DEFERRED MODULE"
        title="Customer Intelligence & VIP Loyalty Center"
        description="Customer CRM directory, cohort spending aggregation (/api/v1/admin/customers), and VIP tier administration are scheduled for VIDEYA v1.1. Order-level client summaries remain visible inside Orders and Returns."
        actions={
          canPreviewQa && onOpenQaPreview ? (
            <button
              type="button"
              onClick={onOpenQaPreview}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] bg-[#101820] hover:bg-[#1E293B] text-white text-xs font-semibold cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              Open QA Preview Only
            </button>
          ) : undefined
        }
      />
      <EmptyState
        title="Customer Directory Deferred to v1.1"
        message="Active v1.0 Admin operations are locked to Dashboard, Products, Inventory, Collections & Drops, Pre-Orders, Orders, Shipping, Returns, Reviews, Selling & GST, Analytics, Staff, and Activity Logs."
        action={
          canPreviewQa && onOpenQaPreview ? (
            <button
              type="button"
              onClick={onOpenQaPreview}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[8px] border border-[#0A84FF] bg-[#0A84FF]/8 text-[#0A84FF] hover:bg-[#0A84FF]/15 text-xs font-semibold cursor-pointer"
            >
              <Award className="w-3.5 h-3.5" />
              Inspect Phase 9.4 CRM &amp; Loyalty QA Preview (Fixtures Only)
            </button>
          ) : undefined
        }
      />
    </div>
  );
}

export function CustomersPage({
  initialTab = 'intelligence',
}: {
  initialTab?: CustomerWorkspaceTab;
}) {
  const { usingDevFixtures } = useAdminStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const canUseQaPreview =
    (import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) &&
    isDevFixtureModeEnabled() &&
    usingDevFixtures;

  const [qaPreviewActive, setQaPreviewActive] = useState(
    () => canUseQaPreview && searchParams.get('preview') === 'qa'
  );

  if (!V1_ADMIN_SCOPE.enableCustomersCrm && !(canUseQaPreview && qaPreviewActive)) {
    return (
      <PermissionRequired permission="customers:read">
        <CustomersDeferredView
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
    <PermissionRequired permission="customers:read">
      <CustomersContent
        initialTab={initialTab}
        isQaOnlyPreview={!V1_ADMIN_SCOPE.enableCustomersCrm && canUseQaPreview}
        onExitQaPreview={
          !V1_ADMIN_SCOPE.enableCustomersCrm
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

export function CustomersContent({
  initialTab = 'intelligence',
  isQaOnlyPreview = false,
  onExitQaPreview,
}: {
  initialTab?: CustomerWorkspaceTab;
  isQaOnlyPreview?: boolean;
  onExitQaPreview?: () => void;
}) {
  const { hasPermission, session } = useAdminAuth();
  const canSendNotifications = session.role === 'OWNER' || session.role === 'MANAGER';
  const [composerOpen, setComposerOpen] = useState(false);
  const { usingDevFixtures, customers: fixtureCustomers, orders, returns, globalSearch } =
    useAdminStore();

  const canViewSpend =
    hasPermission('finance:read') ||
    hasPermission('orders:read') ||
    hasPermission('analytics:financial_details');
  const canViewReviews = hasPermission('reviews:read');
  const canViewReturns = hasPermission('returns:read');
  const canShowLoyaltyWorkspace = V1_ADMIN_SCOPE.enableVipLoyaltyCenter || isQaOnlyPreview || usingDevFixtures;

  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState<CustomerWorkspaceTab>(
    tabParam === 'loyalty' && canShowLoyaltyWorkspace ? 'loyalty' : initialTab
  );

  const [searchInput, setSearchInput] = useState(searchParams.get('q') ?? '');
  const [criteria, setCriteria] = useState<CustomerFilterCriteria>(() => ({
    ...DEFAULT_FILTER_CRITERIA,
    query: searchParams.get('q') ?? '',
  }));
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [selectedCustomer, setSelectedCustomer] = useState<AdminCustomer | null>(null);

  // Live API state (never falls back to fixtures when usingDevFixtures === false)
  const [liveCustomers, setLiveCustomers] = useState<AdminCustomer[]>([]);
  const [liveTotalCount, setLiveTotalCount] = useState<number | null>(null);
  const [liveLoading, setLiveLoading] = useState(!usingDevFixtures);
  const [liveError, setLiveError] = useState<ReturnType<typeof formatCustomerApiError> | null>(
    null
  );
  const requestSeqRef = useRef(0);

  // Sync debounced search input into criteria cleanly
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setCriteria((prev) => (prev.query === searchInput ? prev : { ...prev, query: searchInput }));
      setPage(1);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const loadLiveCustomers = useCallback(async () => {
    if (usingDevFixtures) return;
    const seq = ++requestSeqRef.current;
    setLiveLoading(true);
    setLiveError(null);
    try {
      const res = await fetchAdminCustomers({
        search: criteria.query || globalSearch || undefined,
        accountStatus: criteria.accountStatus,
        loyaltyTier: criteria.loyaltyTier,
        sort: criteria.sort,
        dateFrom: criteria.dateFrom || undefined,
        dateTo: criteria.dateTo || undefined,
        page,
        limit: pageSize,
      });
      if (seq !== requestSeqRef.current) return;
      setLiveCustomers(res.items);
      setLiveTotalCount(res.pagination?.total ?? res.items.length);
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      setLiveCustomers([]);
      setLiveTotalCount(null);
      setLiveError(formatCustomerApiError(err));
    } finally {
      if (seq === requestSeqRef.current) {
        setLiveLoading(false);
      }
    }
  }, [
    criteria.accountStatus,
    criteria.dateFrom,
    criteria.dateTo,
    criteria.loyaltyTier,
    criteria.query,
    criteria.sort,
    globalSearch,
    page,
    pageSize,
    usingDevFixtures,
  ]);

  useEffect(() => {
    if (!usingDevFixtures) {
      void loadLiveCustomers();
    }
  }, [loadLiveCustomers, usingDevFixtures]);

  const activeCustomers = usingDevFixtures ? fixtureCustomers : liveCustomers;
  const effectiveCriteria: CustomerFilterCriteria = useMemo(
    () => ({
      ...criteria,
      query: (criteria.query || globalSearch).trim(),
    }),
    [criteria, globalSearch]
  );

  const kpis = useMemo(() => computeCustomerOverviewKpis(activeCustomers), [activeCustomers]);

  const filteredCustomers = useMemo(
    () => filterAndSortCustomers(activeCustomers, effectiveCriteria),
    [activeCustomers, effectiveCriteria]
  );

  const scopeLabel = usingDevFixtures
    ? `${activeCustomers.length} QA fixture profiles`
    : liveTotalCount !== null && liveTotalCount > activeCustomers.length
      ? `${activeCustomers.length} loaded of ${liveTotalCount} total`
      : `${activeCustomers.length} loaded records`;

  const updateCriteria = (patch: Partial<CustomerFilterCriteria>) => {
    if (patch.query !== undefined) {
      setSearchInput(patch.query);
    }
    setCriteria((prev) => ({ ...prev, ...patch }));
    setPage(1);
  };

  const resetFilters = () => {
    setSearchInput('');
    setCriteria(DEFAULT_FILTER_CRITERIA);
    setPage(1);
  };

  const handleSwitchTab = (next: CustomerWorkspaceTab) => {
    setActiveTab(next);
    const sp = new URLSearchParams(searchParams);
    if (next === 'loyalty') sp.set('tab', 'loyalty');
    else sp.delete('tab');
    setSearchParams(sp, { replace: true });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={
          isQaOnlyPreview
            ? 'QA PREVIEW ONLY · V1.1 CRM & LOYALTY'
            : 'CUSTOMER INTELLIGENCE & LOYALTY'
        }
        title="Customer Intelligence & VIP Loyalty Center"
        description="Inspect verified customer profiles, masked directory records, repeat purchase cadence, and backend-authoritative loyalty memberships within strict RBAC and privacy safeguards."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canShowLoyaltyWorkspace && (
              <div
                role="tablist"
                aria-label="Customer Intelligence views"
                className="inline-flex rounded-[10px] border border-[#E2E8F0] bg-white p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'intelligence'}
                  onClick={() => handleSwitchTab('intelligence')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[7px] text-xs font-semibold transition-colors cursor-pointer ${
                    activeTab === 'intelligence'
                      ? 'bg-[#101820] text-white'
                      : 'text-[#475569] hover:text-[#111827]'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  Customer Intelligence
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'loyalty'}
                  onClick={() => handleSwitchTab('loyalty')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[7px] text-xs font-semibold transition-colors cursor-pointer ${
                    activeTab === 'loyalty'
                      ? 'bg-[#0A84FF] text-white'
                      : 'text-[#475569] hover:text-[#111827]'
                  }`}
                >
                  <Award className="w-3.5 h-3.5" />
                  VIP &amp; Loyalty Center
                </button>
              </div>
            )}

            {!usingDevFixtures && canSendNotifications && (
              <button
                type="button"
                onClick={() => setComposerOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] bg-[#0A84FF] hover:bg-[#0066CC] text-xs font-semibold text-white cursor-pointer"
              >
                <BellRing className="w-3.5 h-3.5" />
                Send Notification
              </button>
            )}

            {!usingDevFixtures && (
              <button
                type="button"
                disabled={liveLoading}
                onClick={() => void loadLiveCustomers()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] border border-[#E2E8F0] bg-white hover:border-[#0A84FF] text-xs font-semibold text-[#111827] disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${liveLoading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            )}

            {isQaOnlyPreview && onExitQaPreview && (
              <button
                type="button"
                onClick={onExitQaPreview}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[8px] border border-[#D97706]/40 bg-[#FEF3C7] text-[#92400E] text-xs font-semibold cursor-pointer"
              >
                Exit QA Preview
              </button>
            )}
          </div>
        }
      />

      {/* Production Scope & Privacy Disclosure */}
      {isQaOnlyPreview ? (
        <InlineFeedback
          tone="warning"
          message="QA PREVIEW ONLY — Synthetic fixtures shown. Customer CRM (/api/v1/admin/customers) and VIP Loyalty remain deferred from VIDEYA v1.0 production navigation."
        />
      ) : (
        <div className="admin-card px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#475569]">
          <span className="inline-flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#0A84FF] shrink-0" />
            Privacy Minimization Active: Email &amp; phone fields remain masked in directory rows
            and are revealed only inside authorized Customer 360 inspection. Bulk PII export is
            disabled until backend export authorization is deployed.
          </span>
          <StatusBadge label={scopeLabel} tone="neutral" />
        </div>
      )}

      {!usingDevFixtures && liveError?.isPermissionError && (
        <div className="admin-card border-[#DC2626]/30 p-6 flex items-start gap-3 text-xs">
          <ShieldAlert className="w-5 h-5 text-[#DC2626] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold text-[#111827]">Backend Permission Denied (HTTP 403)</p>
            <p className="text-[#475569]">{liveError.message}</p>
          </div>
        </div>
      )}

      {activeTab === 'intelligence' ? (
        <>
          <CustomerKpiCards
            kpis={kpis}
            loading={!usingDevFixtures && liveLoading}
            errorMessage={!usingDevFixtures && liveError ? liveError.message : null}
            canViewSpend={canViewSpend}
            scopeLabel={scopeLabel}
          />

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
            <div className="xl:col-span-7">
              <CustomerGrowthChart
                customers={activeCustomers}
                orders={orders}
                loading={!usingDevFixtures && liveLoading}
              />
            </div>
            <div className="xl:col-span-5">
              <CustomerSegmentationChart
                customers={activeCustomers}
                loading={!usingDevFixtures && liveLoading}
                onApplySegmentFilter={(patch) => updateCriteria(patch)}
              />
            </div>
          </div>

          <CustomerDirectoryTable
            customers={usingDevFixtures ? filteredCustomers : activeCustomers}
            totalLoadedCount={activeCustomers.length}
            serverTotalCount={!usingDevFixtures ? liveTotalCount : null}
            criteria={{ ...criteria, query: searchInput }}
            onCriteriaChange={updateCriteria}
            onResetFilters={resetFilters}
            page={page}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={(nextSize) => {
              setPageSize(nextSize);
              setPage(1);
            }}
            loading={!usingDevFixtures && liveLoading}
            errorMessage={!usingDevFixtures && liveError ? liveError.message : null}
            onRetry={!usingDevFixtures ? () => void loadLiveCustomers() : undefined}
            canViewSpend={canViewSpend}
            scopeBannerNote={scopeLabel}
            onSelectCustomer={setSelectedCustomer}
          />

          {!usingDevFixtures && !liveLoading && !liveError && activeCustomers.length === 0 && (
            <div className="admin-card p-4 flex items-start gap-2.5 text-xs text-[#475569]">
              <Info className="w-4 h-4 text-[#0A84FF] shrink-0 mt-0.5" />
              <span>
                Zero customer records were returned by <code>GET /api/v1/admin/customers</code> for
                the current query. No fixture fallback is displayed in live mode.
              </span>
            </div>
          )}
        </>
      ) : (
        <LoyaltyOverview
          customers={activeCustomers}
          usingDevFixtures={usingDevFixtures}
          onSelectCustomer={setSelectedCustomer}
        />
      )}

      <CustomerDetailDrawer
        customer={selectedCustomer}
        orders={orders}
        returns={returns}
        canViewSpend={canViewSpend}
        canViewReviews={canViewReviews}
        canViewReturns={canViewReturns}
        onClose={() => setSelectedCustomer(null)}
      />

      <NotificationComposerPanel open={composerOpen} onClose={() => setComposerOpen(false)} />
    </div>
  );
}
