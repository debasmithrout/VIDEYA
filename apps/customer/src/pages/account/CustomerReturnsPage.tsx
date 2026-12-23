import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  ExternalLink,
  Package,
  RefreshCcw,
  ShieldAlert,
  Truck,
  XCircle,
} from 'lucide-react';
import { AccountShellLayout } from '@/components/account/AccountShellLayout';
import { useCustomerAuth } from '@/context/CustomerAuthContext';
import { formatInr } from '@/services/catalogService';
import {
  cancelCustomerReturn,
  formatCustomerReturnError,
  getCustomerReturnDetail,
  listCustomerReturns,
} from '@/services/returnsService';
import {
  ALL_RETURN_STATUSES,
  RETURN_REASON_OPTIONS,
  type ReturnReason,
  type ReturnRequestRecord,
  type ReturnStatus,
  canCancelCustomerReturn,
  getReturnStatusMeta,
} from '@/types/returns';

function formatIstDateTime(raw: string | null | undefined): string {
  if (!raw) return 'Pending';
  try {
    return (
      new Intl.DateTimeFormat('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Asia/Kolkata',
      }).format(new Date(raw)) + ' IST'
    );
  } catch {
    return raw;
  }
}

function getReasonLabel(reason: ReturnReason): string {
  return RETURN_REASON_OPTIONS.find((opt) => opt.value === reason)?.label ?? reason;
}

function formatPaiseInr(paise: number): string {
  return formatInr(Number((paise / 100).toFixed(2)));
}

export function CustomerReturnsPage() {
  const { isDevPreview, simulateEmpty } = useCustomerAuth();

  const [returnsList, setReturnsList] = useState<ReturnRequestRecord[]>([]);
  const [source, setSource] = useState<'api' | 'dev_fixture'>('api');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<ReturnRequestRecord | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ReturnStatus>('all');

  const [cancelTargetId, setCancelTargetId] = useState<string | null>(null);
  const [cancelNote, setCancelNote] = useState('');
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const loadReturns = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await listCustomerReturns({ isDevPreview, simulateEmpty });
      setReturnsList(res.data);
      setSource(res.source);
      if (selectedId) {
        const match = res.data.find((r) => r.id === selectedId) ?? null;
        setSelectedDetail(match);
      }
    } catch (err) {
      setErrorMsg(formatCustomerReturnError(err, 'GET /api/v1/customer/returns'));
      setReturnsList([]);
    } finally {
      setLoading(false);
    }
  }, [isDevPreview, selectedId, simulateEmpty]);

  useEffect(() => {
    void loadReturns();
  }, [loadReturns]);

  const handleInspectDetail = async (item: ReturnRequestRecord) => {
    if (selectedId === item.id) {
      setSelectedId(null);
      setSelectedDetail(null);
      return;
    }
    setSelectedId(item.id);
    setSelectedDetail(item);
    setDetailLoading(true);
    try {
      const res = await getCustomerReturnDetail(item.id, { isDevPreview });
      setSelectedDetail(res.data);
    } catch {
      // Retain list summary if detail refresh fails cleanly
    } finally {
      setDetailLoading(false);
    }
  };

  const handleConfirmCancel = async (e: FormEvent, ret: ReturnRequestRecord) => {
    e.preventDefault();
    if (cancellingId || !canCancelCustomerReturn(ret.status)) return;

    setCancellingId(ret.id);
    setActionFeedback(null);
    try {
      const res = await cancelCustomerReturn(ret.id, cancelNote, { isDevPreview });
      setReturnsList((prev) =>
        prev.map((entry) => (entry.id === ret.id ? res.data : entry))
      );
      if (selectedId === ret.id) {
        setSelectedDetail(res.data);
      }
      setCancelTargetId(null);
      setCancelNote('');
      setActionFeedback({
        type: 'success',
        message: `Return ${res.data.returnNumber} has been cancelled.`,
      });
    } catch (err) {
      setActionFeedback({
        type: 'error',
        message: formatCustomerReturnError(err, 'cancel return'),
      });
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <AccountShellLayout
      eyebrow="POST-DELIVERY RETURNS & EXCHANGES"
      title="Returns & Refunds"
      description="Track return approvals, courier reverse pickups, QC inspections, and Cashfree refund settlement."
    >
      {source === 'dev_fixture' && (
        <div
          role="status"
          className="p-3.5 bg-white border border-[var(--border-strong)] rounded-arch flex items-start gap-2.5 text-xs text-[var(--color-deep-blue)]"
        >
          <ShieldAlert className="w-4 h-4 text-[var(--color-fuchsia)] shrink-0 mt-0.5" />
          <span>
            <strong>DEMO / MOCK FIXTURES:</strong> Showing sample preview return records while live backend return endpoints are offline.
          </span>
        </div>
      )}

      {actionFeedback && (
        <div
          role={actionFeedback.type === 'error' ? 'alert' : 'status'}
          className={`bg-white border rounded-arch px-4 py-3 text-xs flex items-center justify-between gap-3 border-l-4 ${
            actionFeedback.type === 'error'
              ? 'border-l-[var(--color-fuchsia)] text-[var(--color-deep-blue)]'
              : 'border-l-[var(--color-deep-blue)] text-[var(--color-deep-blue)]'
          }`}
        >
          <span className="flex items-center gap-2">
            {actionFeedback.type === 'error' ? (
              <AlertCircle className="w-4 h-4 text-[var(--color-fuchsia)] shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-[var(--color-deep-blue)] shrink-0" />
            )}
            {actionFeedback.message}
          </span>
          <button
            type="button"
            onClick={() => setActionFeedback(null)}
            className="font-mono text-[10px] uppercase text-[var(--color-fuchsia)] cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {loading && (
        <div className="space-y-4">
          <div className="h-36 bg-white border border-[var(--border-subtle)] rounded-arch animate-pulse" />
          <div className="h-36 bg-white border border-[var(--border-subtle)] rounded-arch animate-pulse" />
        </div>
      )}

      {!loading && errorMsg && (
        <div
          role="alert"
          className="bg-white border border-[var(--border-strong)] border-l-4 border-l-[var(--color-fuchsia)] rounded-arch p-6 space-y-3"
        >
          <div className="flex items-start gap-2.5 text-sm">
            <AlertCircle className="w-5 h-5 text-[var(--color-fuchsia)] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-[var(--color-deep-blue)]">
                Unable to Load Returns
              </p>
              <p className="text-xs text-[var(--ink-secondary)] mt-1">{errorMsg}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void loadReturns()}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-white font-mono text-xs uppercase rounded-arch cursor-pointer"
            >
              <RefreshCcw className="w-3.5 h-3.5" /> Retry
            </button>
            <Link
              to="/login"
              className="inline-flex items-center gap-2 px-4 py-2 border border-[var(--border-strong)] text-[var(--color-deep-blue)] font-mono text-xs uppercase rounded-arch"
            >
              Sign In
            </Link>
          </div>
        </div>
      )}

      {!loading && !errorMsg && returnsList.length === 0 && (
        <div className="bg-white border border-dashed border-[var(--border-strong)] rounded-arch p-10 text-center space-y-3">
          <Package className="w-7 h-7 text-[var(--color-deep-blue)] mx-auto" />
          <h2 className="font-editorial text-xl font-bold text-[var(--color-deep-blue)] uppercase">
            No return or exchange requests yet.
          </h2>
          <p className="text-xs text-[var(--ink-secondary)] max-w-md mx-auto">
            Delivered orders within the active return window can initiate a return or size exchange directly from Order Details.
          </p>
          <Link
            to="/account/orders"
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-arch transition-colors"
          >
            Open My Orders <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}

      {!loading && !errorMsg && returnsList.length > 0 && (() => {
        const q = searchQuery.trim().toLowerCase();
        const filteredReturns = returnsList.filter((ret) => {
          if (statusFilter !== 'all' && ret.status !== statusFilter) return false;
          if (!q) return true;
          return (
            ret.returnNumber.toLowerCase().includes(q) ||
            ret.orderNumber.toLowerCase().includes(q) ||
            ret.items.some((i) => i.title.toLowerCase().includes(q))
          );
        });
        return (
        <div className="space-y-4">
          <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-3.5 flex flex-wrap items-center gap-3">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search return number, order #, or item..."
              aria-label="Search returns"
              className="flex-1 min-w-[200px] px-3 py-2 text-xs bg-white border border-[var(--border-strong)] rounded-sharp text-[var(--color-deep-blue)] focus:outline-none focus:border-[var(--color-fuchsia)]"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | ReturnStatus)}
              aria-label="Filter returns by status"
              className="px-3 py-2 text-xs font-mono uppercase bg-white border border-[var(--border-strong)] rounded-sharp text-[var(--color-deep-blue)] cursor-pointer"
            >
              <option value="all">All Statuses ({returnsList.length})</option>
              {ALL_RETURN_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
          {filteredReturns.length === 0 ? (
            <div className="bg-white border border-dashed border-[var(--border-strong)] rounded-arch p-8 text-center text-xs text-[var(--ink-secondary)]">
              No return requests match your search or selected status filter.
            </div>
          ) : filteredReturns.map((ret) => {
            const statusMeta = getReturnStatusMeta(ret.status);
            const isExpanded = selectedId === ret.id;
            const activeRecord = isExpanded && selectedDetail ? selectedDetail : ret;
            const canCancel = canCancelCustomerReturn(activeRecord.status);

            return (
              <article
                key={ret.id}
                data-return-status={activeRecord.status}
                className="bg-white border border-[var(--border-subtle)] rounded-arch overflow-hidden"
              >
                <div className="p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-3.5">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[var(--color-deep-blue)]">
                          {activeRecord.returnNumber}
                        </span>
                        <span className="px-2 py-0.5 bg-[var(--color-ice-blue)]/70 font-mono text-[10px] uppercase text-[var(--color-deep-blue)] rounded-sharp">
                          {activeRecord.requestType}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--ink-secondary)]">
                        Order{' '}
                        <Link
                          to={`/account/orders/${encodeURIComponent(activeRecord.orderId)}`}
                          className="font-mono font-semibold text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] underline"
                        >
                          #{activeRecord.orderNumber}
                        </Link>{' '}
                        · Reason: {getReasonLabel(activeRecord.reason)} · Requested{' '}
                        {formatIstDateTime(activeRecord.createdAt)}
                      </p>
                    </div>

                    <span
                      className={`px-3 py-1 border font-mono text-[10px] font-bold uppercase tracking-[0.12em] rounded-sharp ${statusMeta.badgeClass}`}
                    >
                      {statusMeta.label}
                    </span>
                  </div>

                  {/* Items Summary */}
                  <div className="space-y-2">
                    {activeRecord.items.map((item) => (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-2 p-3 bg-[var(--color-ice-blue)]/25 border border-[var(--border-subtle)] rounded-sharp text-xs"
                      >
                        <div>
                          <p className="font-semibold text-[var(--color-deep-blue)]">
                            {item.title}
                          </p>
                          <p className="font-mono text-[10px] text-[var(--ink-muted)] uppercase">
                            SKU {item.sku} · Size {item.size} · {item.colorName} · Qty{' '}
                            {item.requestedQty}
                            {item.requestedExchangeSize
                              ? ` → Exchange to ${item.requestedExchangeSize}`
                              : ''}
                          </p>
                        </div>
                        {item.conditionGrade && (
                          <span className="font-mono text-[10px] uppercase px-2 py-0.5 bg-white border border-[var(--border-subtle)] rounded-sharp text-[var(--color-deep-blue)]">
                            QC: {item.conditionGrade.replace(/_/g, ' ')}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Pickup / Refund Highlights */}
                  <div className="flex flex-wrap items-center justify-between gap-3 text-xs pt-1">
                    <p className="text-[var(--ink-secondary)]">{statusMeta.summary}</p>
                    <div className="flex flex-wrap items-center gap-2">
                      {canCancel && (
                        <button
                          type="button"
                          onClick={() => {
                            setCancelTargetId(
                              cancelTargetId === activeRecord.id ? null : activeRecord.id
                            );
                            setCancelNote('');
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[var(--color-fuchsia)] text-[var(--color-fuchsia)] hover:bg-[var(--color-fuchsia)] hover:text-white font-mono text-[10px] font-semibold uppercase rounded-sharp cursor-pointer transition-colors"
                        >
                          <XCircle className="w-3.5 h-3.5" /> Cancel Request
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleInspectDetail(activeRecord)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-white font-mono text-[10px] font-semibold uppercase rounded-sharp cursor-pointer transition-colors"
                      >
                        {isExpanded ? 'Hide Details' : 'View Timeline & Details'}
                      </button>
                    </div>
                  </div>

                  {/* Cancellation Inline Form (Allowed strictly for Requested | Approved) */}
                  {cancelTargetId === activeRecord.id && canCancel && (
                    <form
                      onSubmit={(e) => void handleConfirmCancel(e, activeRecord)}
                      className="p-4 bg-[var(--color-ice-blue)]/35 border border-[var(--color-fuchsia)]/45 rounded-arch space-y-3 text-xs"
                    >
                      <p className="font-semibold text-[var(--color-deep-blue)]">
                        Confirm cancelling {activeRecord.returnNumber}
                      </p>
                      <input
                        type="text"
                        maxLength={500}
                        value={cancelNote}
                        onChange={(e) => setCancelNote(e.target.value)}
                        placeholder="Optional cancellation note (max 500 chars)..."
                        className="w-full px-3 py-2 bg-white border border-[var(--border-strong)] rounded-sharp"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="submit"
                          disabled={cancellingId === activeRecord.id}
                          className="px-4 py-2 bg-[var(--color-fuchsia)] text-white font-mono text-[10px] font-semibold uppercase rounded-sharp cursor-pointer disabled:opacity-50"
                        >
                          {cancellingId === activeRecord.id
                            ? 'Cancelling...'
                            : 'Confirm Cancellation'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setCancelTargetId(null)}
                          className="px-4 py-2 border border-[var(--border-strong)] bg-white font-mono text-[10px] uppercase rounded-sharp cursor-pointer"
                        >
                          Keep Return
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Expanded Details, Pickup, Refund & Full Backend Timeline */}
                  {isExpanded && (
                    <div className="pt-4 border-t border-[var(--border-subtle)] space-y-4">
                      {detailLoading && (
                        <p className="font-mono text-[10px] uppercase text-[var(--ink-muted)]">
                          Syncing latest return details...
                        </p>
                      )}

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                        <div className="p-3.5 border border-[var(--border-subtle)] rounded-arch space-y-1.5">
                          <span className="font-mono text-[10px] font-bold uppercase text-[var(--ink-muted)] block">
                            Customer Note &amp; Evidence
                          </span>
                          <p className="text-[var(--color-deep-blue)]">{activeRecord.customerNote}</p>
                          {activeRecord.rejectionReason && (
                            <p className="text-[var(--color-fuchsia)] font-medium pt-1">
                              Rejection reason: {activeRecord.rejectionReason}
                            </p>
                          )}
                          {activeRecord.inspectionNote && (
                            <p className="text-[var(--ink-secondary)] pt-1">
                              QC Inspection Note: {activeRecord.inspectionNote}
                            </p>
                          )}
                          {activeRecord.evidenceUrls.length > 0 && (
                            <ul className="space-y-1 pt-1">
                              {activeRecord.evidenceUrls.map((url) => (
                                <li key={url}>
                                  <a
                                    href={url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 font-mono text-[10px] text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] underline break-all"
                                  >
                                    {url} <ExternalLink className="w-3 h-3 shrink-0" />
                                  </a>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>

                        <div className="space-y-3">
                          {activeRecord.pickup && (
                            <div className="p-3.5 border border-[var(--border-subtle)] rounded-arch space-y-1">
                              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase text-[var(--color-deep-blue)]">
                                <Truck className="w-3.5 h-3.5 text-[var(--color-fuchsia)]" />
                                Reverse Pickup ({activeRecord.pickup.courierName})
                              </span>
                              <p className="font-mono text-[11px]">
                                AWB: {activeRecord.pickup.awbCode} · Status:{' '}
                                {activeRecord.pickup.status.replace(/_/g, ' ')}
                              </p>
                              {activeRecord.pickup.trackingUrl && (
                                <a
                                  href={activeRecord.pickup.trackingUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 font-mono text-[10px] uppercase text-[var(--color-fuchsia)] hover:underline"
                                >
                                  Track Reverse Shipment <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                            </div>
                          )}

                          {activeRecord.refund && (
                            <div className="p-3.5 bg-[var(--color-ice-blue)]/35 border border-[var(--border-strong)] rounded-arch space-y-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-[10px] font-bold uppercase text-[var(--color-deep-blue)]">
                                  Cashfree Refund Settlement
                                </span>
                                <span className="font-mono text-[10px] uppercase font-bold text-[var(--color-fuchsia)]">
                                  {activeRecord.refund.status === 'completed'
                                    ? 'Refund Completed'
                                    : activeRecord.refund.status === 'failed'
                                      ? 'Refund Failed'
                                      : 'Refund Processing'}
                                </span>
                              </div>
                              <p className="font-mono text-[11px] text-[var(--color-deep-blue)] font-bold">
                                Total: {formatPaiseInr(activeRecord.refund.totalRefundPaise)}
                              </p>
                              <p className="font-mono text-[10px] text-[var(--ink-secondary)]">
                                Garments: {formatPaiseInr(activeRecord.refund.productRefundPaise)} (Incl. GST reversal {formatPaiseInr(activeRecord.refund.gstReversalPaise)}) · Shipping: {formatPaiseInr(activeRecord.refund.shippingRefundPaise)}
                              </p>
                              <p className="font-mono text-[10px] text-[var(--ink-muted)]">
                                Ref: {activeRecord.refund.refundId}
                                {activeRecord.refund.cfRefundId ? ` · PG ${activeRecord.refund.cfRefundId}` : ''}
                                {activeRecord.refund.status === 'completed' && activeRecord.refund.confirmedAtIst
                                  ? ` · Confirmed ${formatIstDateTime(activeRecord.refund.confirmedAtIst)}`
                                  : ' · Awaiting gateway confirmation'}
                              </p>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Return Lifecycle Timeline */}
                      <div className="space-y-2">
                        <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                          Return Lifecycle Events
                        </p>
                        {!Array.isArray(activeRecord.timeline) || activeRecord.timeline.length === 0 ? (
                          <div className="p-3.5 bg-[var(--color-ice-blue)]/25 border border-dashed border-[var(--border-strong)] rounded-sharp text-xs text-[var(--ink-secondary)]">
                            Detailed timeline event history is currently unavailable for status{' '}
                            <strong className="text-[var(--color-deep-blue)]">{statusMeta.label}</strong>.
                            Only verified backend timestamps are shown.
                          </div>
                        ) : (
                          <ol className="space-y-2">
                            {activeRecord.timeline.map((ev) => (
                              <li
                                key={ev.id}
                                className="p-3 border border-[var(--border-subtle)] rounded-sharp flex flex-wrap items-start justify-between gap-2 text-xs"
                              >
                                <div className="flex items-start gap-2 min-w-0">
                                  <Clock className="w-3.5 h-3.5 text-[var(--color-fuchsia)] shrink-0 mt-0.5" />
                                  <div>
                                    <p className="font-semibold text-[var(--color-deep-blue)]">
                                      {ev.status}{' '}
                                      <span className="font-mono text-[10px] font-normal text-[var(--ink-muted)]">
                                        ({ev.actorName})
                                      </span>
                                    </p>
                                    <p className="text-[var(--ink-secondary)]">{ev.note}</p>
                                  </div>
                                </div>
                                <span className="font-mono text-[10px] text-[var(--ink-muted)] shrink-0">
                                  {formatIstDateTime(ev.timestampIst)}
                                </span>
                              </li>
                            ))}
                          </ol>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
        );
      })()}
    </AccountShellLayout>
  );
}
