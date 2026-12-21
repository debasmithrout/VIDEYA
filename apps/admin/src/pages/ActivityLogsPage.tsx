import { useMemo, useState } from 'react';
import { RefreshCcw, ShieldCheck } from 'lucide-react';
import { PageHeader, PermissionRequired } from '@/components/common/AdminPrimitives';
import {
  FilterChipBar,
  InlineFeedback,
  ModuleLoadingSkeleton,
  ModuleUnavailableState,
  SearchField,
} from '@/components/common/CommercePrimitives';
import { ActivityDetailDrawer } from '@/components/activity/ActivityDetailDrawer';
import { ActivityKpiCards } from '@/components/activity/ActivityKpiCards';
import { ActivityLogTable } from '@/components/activity/ActivityLogTable';
import { ActivityTrendChart } from '@/components/activity/ActivityTrendChart';
import {
  type ActivityCategory,
  type ActivitySortOption,
  computeActivityAnalytics,
  filterAndSortActivityLogs,
} from '@/components/activity/activityDisplayHelpers';
import { useAdminStore } from '@/context/AdminStoreContext';
import type { ActivityLogEntry, AdminRole } from '@/types/admin';

export function ActivityLogsPage() {
  return (
    <PermissionRequired permission="logs:read">
      <ActivityLogsContent />
    </PermissionRequired>
  );
}

export function ActivityLogsContent() {
  const {
    activityLogs,
    usingDevFixtures,
    loadingLiveModules,
    liveSyncError,
    refreshLiveModules,
  } = useAdminStore();

  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | ActivityCategory>('all');
  const [resourceType, setResourceType] = useState('all');
  const [role, setRole] = useState<'all' | AdminRole>('all');
  const [failedOnly, setFailedOnly] = useState(false);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sort, setSort] = useState<ActivitySortOption>('newest');
  const [selectedLog, setSelectedLog] = useState<ActivityLogEntry | null>(null);

  const availableResourceTypes = useMemo(() => {
    const set = new Set<string>(activityLogs.map((l) => l.resourceType).filter(Boolean));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [activityLogs]);

  const analytics = useMemo(
    () => computeActivityAnalytics(activityLogs),
    [activityLogs]
  );

  const filteredLogs = useMemo(
    () =>
      filterAndSortActivityLogs(activityLogs, {
        query,
        category,
        resourceType,
        role,
        failedOnly,
        dateFrom,
        dateTo,
        sort,
      }),
    [activityLogs, category, dateFrom, dateTo, failedOnly, query, resourceType, role, sort]
  );

  const handleResetFilters = () => {
    setQuery('');
    setCategory('all');
    setResourceType('all');
    setRole('all');
    setFailedOnly(false);
    setDateFrom('');
    setDateTo('');
    setSort('newest');
  };

  const liveUnavailable =
    !usingDevFixtures && !loadingLiveModules && Boolean(liveSyncError) && activityLogs.length === 0;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="ADMIN CONTROL · IMMUTABLE AUDIT TRAIL"
        title="Admin Activity Logs"
        description="Inspect authoritative administrative mutations, sign-in events, staff updates, and redacted state snapshots stored in append-only database audit tables."
        actions={
          <button
            type="button"
            onClick={() => void refreshLiveModules()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] bg-[#101820] hover:bg-[#0A84FF] text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            <RefreshCcw className="w-3.5 h-3.5" />
            Refresh
          </button>
        }
      />

      {usingDevFixtures && (
        <InlineFeedback
          tone="info"
          message="DEVELOPMENT PREVIEW DATA: Showing isolated preview audit logs. Production reads /api/v1/admin/logs (redacted server-side, append-only PostgreSQL trigger enforced)."
        />
      )}

      {liveSyncError && !liveUnavailable && (
        <InlineFeedback tone="warning" message={liveSyncError} />
      )}

      <ActivityKpiCards
        metrics={analytics.metrics}
        loading={loadingLiveModules}
        errorMessage={liveUnavailable ? liveSyncError : null}
        scopeLabel={usingDevFixtures ? 'Loaded Preview Logs' : 'Loaded Server Logs (Latest 200)'}
      />

      {!loadingLiveModules && !liveUnavailable && (
        <ActivityTrendChart
          trendPoints={analytics.trendPoints}
          roleSlices={analytics.roleSlices}
          activeRoleFilter={role}
          onSelectRole={setRole}
          scopeLabel="Chronological event counts in IST across loaded audit entries."
        />
      )}

      {/* Filter Bar */}
      <div className="admin-card p-4 space-y-3.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <FilterChipBar<'all' | ActivityCategory>
            ariaLabel="Filter audit logs by domain category"
            value={category}
            onChange={setCategory}
            options={[
              { id: 'all', label: 'All Events', count: analytics.metrics.totalEvents },
              {
                id: 'staff_auth',
                label: 'Staff & Auth',
                count: analytics.metrics.staffAuthEvents,
                tone: 'accent',
              },
              {
                id: 'commerce',
                label: 'Commerce Ops',
                count: analytics.metrics.commerceEvents,
                tone: 'success',
              },
              {
                id: 'config',
                label: 'Config & Content',
                count: analytics.metrics.configEvents,
                tone: 'default',
              },
            ]}
          />

          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-pressed={failedOnly}
              onClick={() => setFailedOnly((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] border text-xs font-medium cursor-pointer transition-colors ${
                failedOnly
                  ? 'bg-[#D97706] text-white border-[#D97706]'
                  : 'bg-white text-[#475569] border-[#E2E8F0] hover:text-[#111827]'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Failed / Denied ({analytics.metrics.failedEvents})
            </button>
            <button
              type="button"
              onClick={handleResetFilters}
              className="px-3 py-1.5 rounded-[8px] border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-xs font-medium text-[#64748B] cursor-pointer"
            >
              Reset
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          <SearchField
            value={query}
            onChange={setQuery}
            placeholder="Search actor, action, resource, or event ID..."
            ariaLabel="Search activity logs"
            className="sm:col-span-2"
          />

          <select
            aria-label="Filter by resource module"
            value={resourceType}
            onChange={(e) => setResourceType(e.target.value)}
            className="min-w-0 px-3 py-2 border border-[#E2E8F0] bg-white rounded-[8px] text-xs font-medium text-[#111827]"
          >
            <option value="all">All Modules</option>
            {availableResourceTypes.map((rt) => (
              <option key={rt} value={rt}>
                {rt}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by actor role"
            value={role}
            onChange={(e) => setRole(e.target.value as 'all' | AdminRole)}
            className="min-w-0 px-3 py-2 border border-[#E2E8F0] bg-white rounded-[8px] text-xs font-medium text-[#111827]"
          >
            <option value="all">All Roles</option>
            <option value="OWNER">OWNER</option>
            <option value="MANAGER">MANAGER</option>
            <option value="ORDER_STAFF">ORDER_STAFF</option>
            <option value="CONTENT_STAFF">CONTENT_STAFF</option>
            <option value="INVENTORY_STAFF">INVENTORY_STAFF</option>
          </select>

          <input
            type="date"
            aria-label="Filter from date (IST)"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="min-w-0 px-3 py-2 border border-[#E2E8F0] bg-white rounded-[8px] text-xs font-mono text-[#111827]"
          />

          <div className="flex items-center gap-2 min-w-0">
            <input
              type="date"
              aria-label="Filter to date (IST)"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="min-w-0 flex-1 px-2.5 py-2 border border-[#E2E8F0] bg-white rounded-[8px] text-xs font-mono text-[#111827]"
            />
            <select
              aria-label="Sort activity logs"
              value={sort}
              onChange={(e) => setSort(e.target.value as ActivitySortOption)}
              className="min-w-0 px-2.5 py-2 border border-[#E2E8F0] bg-white rounded-[8px] text-xs font-medium text-[#111827]"
            >
              <option value="newest">Newest</option>
              <option value="oldest">Oldest</option>
              <option value="actor">Actor</option>
            </select>
          </div>
        </div>
      </div>

      {loadingLiveModules && activityLogs.length === 0 ? (
        <ModuleLoadingSkeleton rows={5} />
      ) : liveUnavailable ? (
        <ModuleUnavailableState
          title="Activity Logs API Unavailable"
          message={liveSyncError ?? 'Unable to load /api/v1/admin/logs.'}
          onRetry={() => void refreshLiveModules()}
          retrying={loadingLiveModules}
        />
      ) : (
        <ActivityLogTable
          logs={filteredLogs}
          onInspectLog={(log) => setSelectedLog(log)}
          onResetFilters={handleResetFilters}
        />
      )}

      {selectedLog && (
        <ActivityDetailDrawer
          log={selectedLog}
          onClose={() => setSelectedLog(null)}
        />
      )}
    </div>
  );
}
