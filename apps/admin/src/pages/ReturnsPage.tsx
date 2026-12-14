import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Eye,
  RefreshCcw,
  Search,
  ShieldAlert,
} from 'lucide-react';
import {
  EmptyState,
  PageHeader,
  PermissionRequired,
  StatusBadge,
} from '@/components/common/AdminPrimitives';
import { ReturnDetailDrawer } from '@/components/returns/ReturnDetailDrawer';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { isDevFixtureModeEnabled } from '@/services/adminApiClient';
import {
  type AdminReturnsDevScenario,
  formatAdminReturnError,
  formatRupeesInr,
  listAdminReturns,
  validateAdminDatePair,
} from '@/services/adminReturnsService';
import {
  ADMIN_RETURN_REASON_LABELS,
  ALL_ADMIN_RETURN_STATUSES,
  type AdminReturnStatus,
  type AdminReturnSummaryDto,
  type AdminReturnsPaginationMeta,
} from '@/types/returns';

export function ReturnsPage() {
  return (
    <PermissionRequired permission="returns:read">
      <ReturnsManagementContent />
    </PermissionRequired>
  );
}

export function ReturnsManagementContent() {
  const { session } = useAdminAuth();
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

  const handleApplyFilters = (e: FormEvent) => {
    e.preventDefault();
    const dateErr = validateAdminDatePair(startDate, endDate);
    if (dateErr) {
      setFilterError(dateErr);
      return;
    }
    setFilterError(null);
    setPage(1);
    setSearchApplied(searchInput);
    setDateRangeApplied({ start: startDate.trim(), end: endDate.trim() });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="POST-ORDER RETURNS, QC & CASHFREE REFUNDS"
        title="Returns & Size Exchanges"
        description="API-backed return approvals, Shiprocket reverse pickup dispatch, warehouse receipt counting, QC grading, inventory restocking, and OWNER-only Cashfree refund reconciliation."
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
                className="px-2.5 py-1.5 border border-[var(--border-strong)] bg-white font-mono text-[10px] uppercase rounded-sharp"
              >
                <option value="default">Preview: Demo Data</option>
                <option value="empty">Preview: Empty List</option>
                <option value="api_offline">Preview: API Offline</option>
              </select>
            )}
            <button
              type="button"
              onClick={() => void loadReturns()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#134371] hover:bg-[#DB0D75] text-white font-mono text-[10px] uppercase rounded-sharp cursor-pointer"
            >
              <RefreshCcw className="w-3.5 h-3.5" /> Refresh
            </button>
          </div>
        }
      />

      {source === 'dev_fixture' && (
        <div
          role="status"
          className="p-3.5 bg-[#134371] text-white rounded-arch flex items-start gap-2.5 text-xs"
        >
          <ShieldAlert className="w-4 h-4 text-[#DB0D75] shrink-0 mt-0.5" />
          <span>
            <strong className="font-mono uppercase tracking-[0.12em]">
              DEVELOPMENT PREVIEW DATA:
            </strong>{' '}
            Showing isolated Dev/Preview demo fixtures matching the backend Phase 6 contract. Never treated as real persisted database transactions.
          </span>
        </div>
      )}

      {/* Explicit RBAC Documentation Banner */}
      <div className="p-3 bg-white border border-[var(--border-subtle)] rounded-arch text-[11px] text-[var(--ink-secondary)] flex items-start gap-2.5">
        <ShieldAlert className="w-4 h-4 text-[#134371] shrink-0 mt-0.5" />
        <span>
          <strong>Role Matrix ({session.role}):</strong> Approve/Reject/Receive/Inspect require{' '}
          <code>returns:write</code>; Reverse Pickup requires <code>returns:write</code> +{' '}
          <code>shipping:write</code>; Restock requires <code>inventory:write</code>; Cashfree Refund &amp; Reconcile are{' '}
          <strong>OWNER</strong>-only.{' '}
          <em>Note: INVENTORY_STAFF holds <code>inventory:write</code> but lacks <code>returns:read</code>, so Inventory Staff cannot open <code>GET /admin/returns</code> without backend RBAC expansion.</em>
        </span>
      </div>

      {feedback && (
        <div className="bg-white border-l-4 border-[#DB0D75] px-4 py-3 text-xs font-medium flex items-center justify-between">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="font-mono text-[10px] uppercase text-[#DB0D75] cursor-pointer"
          >
            DISMISS
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <form
        onSubmit={handleApplyFilters}
        className="bg-white border border-[var(--border-subtle)] rounded-arch p-4 space-y-3 text-xs"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="flex items-center gap-2 border border-[var(--border-subtle)] px-3 py-2 rounded-sharp lg:col-span-2">
            <Search className="w-3.5 h-3.5 text-[#134371]" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search Return #, Order #, Customer..."
              className="w-full bg-transparent focus:outline-none"
            />
          </div>

          <select
            aria-label="Filter by return status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as '' | AdminReturnStatus);
              setPage(1);
            }}
            className="px-3 py-2 border border-[var(--border-subtle)] rounded-sharp bg-white"
          >
            <option value="">All Statuses (13 States)</option>
            {ALL_ADMIN_RETURN_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <input
            type="date"
            aria-label="Start date (IST)"
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value);
              setFilterError(null);
            }}
            className="px-3 py-2 border border-[var(--border-subtle)] rounded-sharp font-mono"
          />
          <input
            type="date"
            aria-label="End date (IST)"
            value={endDate}
            onChange={(e) => {
              setEndDate(e.target.value);
              setFilterError(null);
            }}
            className="px-3 py-2 border border-[var(--border-subtle)] rounded-sharp font-mono"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          {filterError ? (
            <span className="text-[#DB0D75] font-medium">{filterError}</span>
          ) : (
            <span className="font-mono text-[10px] text-[var(--ink-muted)]">
              IST date filters require both Start and End dates together.
            </span>
          )}
          <div className="flex items-center gap-2">
            <select
              aria-label="Rows per page"
              value={limit}
              onChange={(e) => {
                setLimit(Number(e.target.value));
                setPage(1);
              }}
              className="px-2.5 py-1.5 border border-[var(--border-subtle)] rounded-sharp font-mono text-[11px]"
            >
              <option value={10}>10 / page</option>
              <option value={25}>25 / page</option>
              <option value={50}>50 / page</option>
            </select>
            <button
              type="submit"
              className="px-4 py-1.5 bg-[#134371] hover:bg-[#DB0D75] text-white font-mono text-[10px] font-semibold uppercase rounded-sharp cursor-pointer"
            >
              Apply Filters
            </button>
          </div>
        </div>
      </form>

      {loading && (
        <div className="h-56 bg-white border border-[var(--border-subtle)] rounded-arch animate-pulse" />
      )}

      {!loading && errorMsg && (
        <div
          role="alert"
          className="bg-white border border-[#DB0D75] border-l-4 rounded-arch p-5 space-y-3 text-xs"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-5 h-5 text-[#DB0D75] shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-[#134371]">Returns Queue Unavailable</p>
              <p className="text-[var(--ink-secondary)] mt-0.5">{errorMsg}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadReturns()}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#134371] text-white font-mono text-[10px] uppercase rounded-sharp cursor-pointer"
          >
            <RefreshCcw className="w-3.5 h-3.5" /> Retry
          </button>
        </div>
      )}

      {!loading && !errorMsg && items.length === 0 && (
        <EmptyState
          title="No Matching Return Requests"
          message="No return or exchange records match the selected backend filters."
        />
      )}

      {!loading && !errorMsg && items.length > 0 && (
        <div className="bg-white border border-[var(--border-subtle)] rounded-arch overflow-hidden card-elevation">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#134371] text-white font-mono text-[10px] uppercase tracking-[0.12em]">
                <tr>
                  <th className="py-3 px-4">Return #</th>
                  <th className="py-3 px-3">Order #</th>
                  <th className="py-3 px-3">Customer</th>
                  <th className="py-3 px-3">Type / Reason</th>
                  <th className="py-3 px-3">Units</th>
                  <th className="py-3 px-3">Est. Refund</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {items.map((req) => (
                  <tr key={req.id} className="hover:bg-[#D8E2EB]/25">
                    <td className="py-3 px-4 font-mono font-bold text-[#134371]">
                      {req.returnNumber}
                    </td>
                    <td className="py-3 px-3 font-mono">#{req.orderNumber}</td>
                    <td className="py-3 px-3 font-semibold">{req.customerName}</td>
                    <td className="py-3 px-3">
                      <span className="font-mono uppercase text-[10px] text-[#DB0D75] font-semibold block">
                        {req.requestType}
                      </span>
                      <span className="text-[var(--ink-secondary)]">
                        {ADMIN_RETURN_REASON_LABELS[req.reason] ?? req.reason}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-mono">{req.totalRequestedQty}</td>
                    <td className="py-3 px-3 font-mono font-bold text-[#134371]">
                      {formatRupeesInr(req.estimatedRefundInr)}
                    </td>
                    <td className="py-3 px-3">
                      <StatusBadge
                        label={req.status}
                        tone={
                          req.status === 'Rejected' || req.status === 'Inspection Failed'
                            ? 'fuchsia'
                            : req.status === 'Refunded' || req.status === 'Inspection Passed'
                              ? 'navy'
                              : 'ice'
                        }
                      />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedReturnId(req.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 border border-[var(--border-strong)] hover:bg-[#134371] hover:text-white font-mono text-[10px] uppercase rounded-sharp cursor-pointer"
                      >
                        <Eye className="w-3 h-3" /> Manage
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination Bar */}
          <div className="px-4 py-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-mono text-[11px] text-[var(--ink-muted)]">
              Page {pagination.page} of {Math.max(1, pagination.total_pages)} ·{' '}
              {pagination.total} total returns
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1 border border-[var(--border-strong)] font-mono text-[10px] uppercase rounded-sharp cursor-pointer disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Prev
              </button>
              <button
                type="button"
                disabled={page >= pagination.total_pages}
                onClick={() => setPage((p) => p + 1)}
                className="inline-flex items-center gap-1 px-2.5 py-1 border border-[var(--border-strong)] font-mono text-[10px] uppercase rounded-sharp cursor-pointer disabled:opacity-40"
              >
                Next <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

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
