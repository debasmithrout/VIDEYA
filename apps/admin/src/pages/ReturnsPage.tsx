import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCcw, ShieldAlert } from 'lucide-react';
import {
  PageHeader,
  PermissionRequired,
} from '@/components/common/AdminPrimitives';
import {
  FilterChipBar,
  InlineFeedback,
  ModuleLoadingSkeleton,
  ModuleUnavailableState,
  SearchField,
} from '@/components/common/CommercePrimitives';
import { ReturnDetailDrawer } from '@/components/returns/ReturnDetailDrawer';
import { ReturnDirectoryTable } from '@/components/returns/ReturnDirectoryTable';
import { ReturnsAnalytics } from '@/components/returns/ReturnsAnalytics';
import { ReturnsKpiCards } from '@/components/returns/ReturnsKpiCards';
import { ReturnVerificationQueue } from '@/components/returns/ReturnVerificationQueue';
import { computeReturnsAnalytics } from '@/components/returns/returnDisplayHelpers';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { isDevFixtureModeEnabled } from '@/services/adminApiClient';
import {
  type AdminReturnsDevScenario,
  formatAdminReturnError,
  listAdminReturns,
  validateAdminDatePair,
} from '@/services/adminReturnsService';
import {
  ALL_ADMIN_RETURN_STATUSES,
  type AdminReturnStatus,
  type AdminReturnSummaryDto,
  type AdminReturnsPaginationMeta,
} from '@/types/returns';

type QuickStageFilter = 'all' | 'Requested' | 'Inspection Pending' | 'Inspection Passed' | 'Refund Pending';

export function ReturnsPage() {
  return (
    <PermissionRequired permission="returns:read">
      <ReturnsManagementContent />
    </PermissionRequired>
  );
}

export function ReturnsManagementContent() {
  const { session, hasPermission } = useAdminAuth();
  const canReadOrders = hasPermission('orders:read');
  const isDevFixtureAllowed =
    (import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) && isDevFixtureModeEnabled();

  const [devScenario, setDevScenario] = useState<AdminReturnsDevScenario>('default');
  const [statusFilter, setStatusFilter] = useState<'' | AdminReturnStatus>('');
  const [searchInput, setSearchInput] = useState('');
  const [searchApplied, setSearchApplied] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [dateRangeApplied, setDateRangeApplied] = useState<{ start: string; end: string }>({
    start: '',
    end: '',
  });
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);

  const [items, setItems] = useState<AdminReturnSummaryDto[]>([]);
  const [pagination, setPagination] = useState<AdminReturnsPaginationMeta>({
    page: 1,
    limit: 25,
    total: 0,
    total_pages: 0,
  });
  const [source, setSource] = useState<'api' | 'dev_fixture'>('api');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [filterError, setFilterError] = useState<string | null>(null);

  const [selectedReturnId, setSelectedReturnId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadReturns = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await listAdminReturns(
        {
          status: statusFilter || undefined,
          search: searchApplied || undefined,
          start: dateRangeApplied.start || undefined,
          end: dateRangeApplied.end || undefined,
          page,
          limit,
        },
        { devScenario }
      );
      setItems(res.items);
      setPagination(res.pagination);
      setSource(res.source);
    } catch (err) {
      setItems([]);
      setErrorMsg(formatAdminReturnError(err, 'GET /api/v1/admin/returns'));
    } finally {
      setLoading(false);
    }
  }, [
    dateRangeApplied.end,
    dateRangeApplied.start,
    devScenario,
    limit,
    page,
    searchApplied,
    statusFilter,
  ]);

  useEffect(() => {
    void loadReturns();
  }, [loadReturns]);

  const analytics = useMemo(() => computeReturnsAnalytics(items), [items]);

  const handleApplyFilters = (e: FormEvent) => {
    e.preventDefault();
    const pairErr = validateAdminDatePair(startDate, endDate);
    if (pairErr) {
      setFilterError(pairErr);
      return;
    }
    setFilterError(null);
    setPage(1);
    setSearchApplied(searchInput);
    setDateRangeApplied({ start: startDate.trim(), end: endDate.trim() });
  };

  const handleResetFilters = () => {
    setFilterError(null);
    setStatusFilter('');
    setSearchInput('');
    setSearchApplied('');
    setStartDate('');
    setEndDate('');
    setDateRangeApplied({ start: '', end: '' });
    setPage(1);
  };

  const activeChip: QuickStageFilter =
    statusFilter === '' ||
    statusFilter === 'Requested' ||
    statusFilter === 'Inspection Pending' ||
    statusFilter === 'Inspection Passed' ||
    statusFilter === 'Refund Pending'
      ? ((statusFilter || 'all') as QuickStageFilter)
      : 'all';

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="COMMERCE OPERATIONS · RETURNS & QC"
        title="Returns & Size Exchanges"
        description="End-to-end post-order approvals, Shiprocket reverse pickups, warehouse receipt verification, QC grading, inventory restock, and OWNER-only Cashfree refund settlement."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {isDevFixtureAllowed && (
              <select
                aria-label="Dev preview returns scenario"
                value={devScenario}
                onChange={(e) => {
                  setDevScenario(e.target.value as AdminReturnsDevScenario);
                  setPage(1);
                }}
                className="px-3 py-2 bg-white border border-[#E2E8F0] rounded-[8px] text-xs font-medium text-[#111827]"
              >
                <option value="default">Preview: Demo Data</option>
                <option value="empty">Preview: Empty List</option>
                <option value="api_offline">Preview: API Offline</option>
              </select>
            )}
            <button
              type="button"
              onClick={() => void loadReturns()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] bg-[#101820] hover:bg-[#0A84FF] text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <RefreshCcw className="w-3.5 h-3.5" />
              Refresh
            </button>
          </div>
        }
      />

      {source === 'dev_fixture' && (
        <InlineFeedback
          tone="info"
          message="DEVELOPMENT PREVIEW DATA: Showing isolated Phase 6 return fixtures. Production writes execute strictly against authenticated backend endpoints."
        />
      )}

      {/* Explicit RBAC Disclosure Banner */}
      <div className="px-4 py-3 bg-white border border-[#E2E8F0] rounded-[12px] text-xs text-[#64748B] flex items-start gap-2.5 shadow-2xs">
        <ShieldAlert className="w-4 h-4 text-[#0A84FF] shrink-0 mt-0.5" />
        <span>
          <strong className="text-[#111827]">Role Matrix ({session.role}):</strong> Approve, Reject, Receive &amp; QC Inspect require{' '}
          <code>returns:write</code>; Reverse Pickup requires <code>returns:write</code> +{' '}
          <code>shipping:write</code>; Restock requires <code>inventory:write</code>; Cashfree Refund &amp; Reconcile are{' '}
          <strong className="text-[#111827]">OWNER</strong>-only.{' '}
          <em>INVENTORY_STAFF holds <code>inventory:write</code> without <code>returns:read</code>, so Inventory Staff cannot query GET /admin/returns.</em>
        </span>
      </div>

      {feedback && (
        <InlineFeedback
          tone="success"
          message={feedback}
          onDismiss={() => setFeedback(null)}
        />
      )}

      {/* KPI Summary Cards */}
      <ReturnsKpiCards
        kpis={analytics.kpis}
        totalServerCount={pagination.total}
        loading={loading}
        errorMessage={errorMsg}
        scopeLabel={source === 'dev_fixture' ? 'Preview Scope' : 'Live Page Scope'}
      />

      {/* Filter Toolbar */}
      <form
        onSubmit={handleApplyFilters}
        className="admin-card p-4 space-y-3.5 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <FilterChipBar<QuickStageFilter>
            ariaLabel="Quick return stage filter"
            value={activeChip}
            onChange={(next) => {
              setPage(1);
              setStatusFilter(next === 'all' ? '' : next);
            }}
            options={[
              { id: 'all', label: 'All States' },
              {
                id: 'Requested',
                label: 'Requested',
                count: analytics.kpis.pendingReviewCount,
                tone: 'warning',
              },
              {
                id: 'Inspection Pending',
                label: 'Inspection Pending',
                tone: 'accent',
              },
              {
                id: 'Inspection Passed',
                label: 'Inspection Passed',
                tone: 'success',
              },
              {
                id: 'Refund Pending',
                label: 'Refund Pending',
                count: analytics.kpis.refundPendingCount,
                tone: 'error',
              },
            ]}
          />
          <span className="text-[11px] font-mono text-[#64748B]">
            13 Backend Lifecycle States
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          <SearchField
            value={searchInput}
            onChange={setSearchInput}
            placeholder="Search Return #, Order #, Customer..."
            ariaLabel="Search returns"
            className="sm:col-span-2"
          />

          <select
            aria-label="Filter by return status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as '' | AdminReturnStatus);
              setPage(1);
            }}
            className="px-3 py-2 border border-[#E2E8F0] bg-white rounded-[8px] text-xs font-medium text-[#111827] focus:outline-none focus:border-[#0A84FF]"
          >
            <option value="">All Statuses (13 States)</option>
            {ALL_ADMIN_RETURN_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <input
            type="date"
            aria-label="Start date (IST)"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="px-3 py-2 border border-[#E2E8F0] bg-white rounded-[8px] text-xs font-mono text-[#111827] focus:outline-none focus:border-[#0A84FF]"
          />

          <input
            type="date"
            aria-label="End date (IST)"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="px-3 py-2 border border-[#E2E8F0] bg-white rounded-[8px] text-xs font-mono text-[#111827] focus:outline-none focus:border-[#0A84FF]"
          />

          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="flex-1 px-4 py-2 rounded-[8px] bg-[#0A84FF] hover:bg-[#006FE0] text-white text-xs font-semibold cursor-pointer"
            >
              Apply
            </button>
            <button
              type="button"
              onClick={handleResetFilters}
              className="px-3 py-2 rounded-[8px] border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-xs font-medium text-[#64748B] cursor-pointer"
            >
              Reset
            </button>
          </div>
        </div>

        <p className="text-[11px] text-[#64748B]">
          IST date range filters require both Start and End dates together.
        </p>

        {filterError && <InlineFeedback tone="error" message={filterError} />}
      </form>

      {/* Main Content States */}
      {loading ? (
        <ModuleLoadingSkeleton rows={5} />
      ) : errorMsg ? (
        <ModuleUnavailableState
          title="Returns Operations API Unavailable"
          message={errorMsg}
          onRetry={() => void loadReturns()}
          retrying={loading}
        />
      ) : (
        <>
          <ReturnsAnalytics
            analytics={analytics}
            activeStatusFilter={statusFilter}
            onSelectStatus={(next) => {
              setPage(1);
              setStatusFilter(next);
            }}
            totalServerCount={pagination.total}
          />

          <ReturnVerificationQueue
            items={items}
            onInspectReturn={(id) => setSelectedReturnId(id)}
          />

          <ReturnDirectoryTable
            items={items}
            pagination={pagination}
            canReadOrders={canReadOrders}
            onSelectReturn={(id) => setSelectedReturnId(id)}
            onPageChange={(nextPage) => setPage(nextPage)}
            onLimitChange={(nextLimit) => {
              setLimit(nextLimit);
              setPage(1);
            }}
            onResetFilters={handleResetFilters}
          />
        </>
      )}

      {/* Detail Verification & Refund Drawer */}
      {selectedReturnId && (
        <ReturnDetailDrawer
          returnId={selectedReturnId}
          onClose={() => setSelectedReturnId(null)}
          onUpdated={(msg) => {
            setFeedback(msg);
            void loadReturns();
          }}
        />
      )}
    </div>
  );
}
