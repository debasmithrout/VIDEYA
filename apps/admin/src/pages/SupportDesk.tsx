import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Headphones, PhoneCall, RefreshCw, Ticket } from 'lucide-react';
import {
  EmptyState,
  PageHeader,
  PermissionRequired,
  StatusBadge,
} from '@/components/common/AdminPrimitives';
import { InlineFeedback } from '@/components/common/CommercePrimitives';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { useAdminStore } from '@/context/AdminStoreContext';
import { adminApiClient, AdminApiError } from '@/services/adminApiClient';

export type SupportCaseSummary = {
  reference: string;
  topic: string;
  assignedToMe: boolean;
  callbackRequested: boolean;
  orderReference?: string;
  messages: readonly { sender: string; text: string }[];
  history: readonly string[];
};

interface SupportTicketRow {
  id: string;
  ticket_reference: string;
  customer_id: string | null;
  order_id: string | null;
  order_number: string | null;
  name: string;
  email: string;
  category: string;
  subject: string;
  status: string;
  priority: string;
  assigned_staff_id: string | null;
  created_at: string;
  updated_at: string;
}

interface SupportCallbackRow {
  id: string;
  conversation_id: string | null;
  customer_id: string;
  order_id: string | null;
  status: string;
  claimed_by_staff_id: string | null;
  claimed_at: string | null;
  scheduled_for: string | null;
  notes: string | null;
  created_at: string;
}

type QueueTab = 'tickets' | 'callbacks';

function formatErr(err: unknown): string {
  if (err instanceof AdminApiError) return err.message;
  if (err instanceof Error) return err.message;
  return 'Support request failed.';
}

export function SupportDesk({ cases }: { cases?: readonly SupportCaseSummary[] }) {
  // Preserve standalone presentation mode if callers explicitly pass static `cases`.
  if (cases) {
    return <StaticSupportDesk cases={cases} />;
  }
  return (
    <PermissionRequired permission="support:read">
      <LiveSupportDesk />
    </PermissionRequired>
  );
}

function StaticSupportDesk({ cases }: { cases: readonly SupportCaseSummary[] }) {
  const [queue, setQueue] = useState('Open tickets');
  const [reference, setReference] = useState('');
  const visible = cases.filter((item) =>
    queue === 'Assigned to me'
      ? item.assignedToMe
      : queue === 'Callback queue'
        ? item.callbackRequested
        : true
  );
  const selected = visible.find((item) => item.reference === reference);
  return (
    <section className="p-4 space-y-4 [overflow-wrap:anywhere]">
      <h1 className="text-2xl font-semibold">Support overview</h1>
      <div className="flex flex-wrap gap-2">
        {['Open tickets', 'Assigned to me', 'Callback queue'].map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={name === queue}
            className="border rounded-lg p-3 aria-pressed:bg-blue-700 aria-pressed:text-white"
            onClick={() => {
              setQueue(name);
              setReference('');
            }}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        <div>
          {visible.map((item) => (
            <button
              key={item.reference}
              type="button"
              className="block w-full text-left p-3 border-b"
              aria-pressed={selected === item}
              onClick={() => setReference(item.reference)}
            >
              {item.reference} · {item.topic}
            </button>
          ))}
          {!visible.length && <p>No tickets in this queue.</p>}
        </div>
        {selected && (
          <article key={selected.reference} className="space-y-3 lg:col-span-2">
            <h2 className="font-bold">
              {selected.topic} · {selected.orderReference}
            </h2>
            <ol>
              {selected.messages.map((message, i) => (
                <li key={i}>
                  <strong>{message.sender}</strong> {message.text}
                </li>
              ))}
            </ol>
            <details>
              <summary>Case history</summary>
              {selected.history.map((line, i) => (
                <p key={i}>{line}</p>
              ))}
            </details>
          </article>
        )}
      </div>
    </section>
  );
}

function LiveSupportDesk() {
  const { hasPermission, session } = useAdminAuth();
  const { usingDevFixtures } = useAdminStore();
  const canWrite = hasPermission('support:write');

  const [tab, setTab] = useState<QueueTab>('tickets');
  const [tickets, setTickets] = useState<SupportTicketRow[]>([]);
  const [callbacks, setCallbacks] = useState<SupportCallbackRow[]>([]);
  const [loading, setLoading] = useState(!usingDevFixtures);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; message: string } | null>(
    null
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadQueues = useCallback(async () => {
    if (usingDevFixtures) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const [ticketRes, callbackRes] = await Promise.all([
        adminApiClient.get<SupportTicketRow[]>('/admin/support/tickets'),
        adminApiClient.get<SupportCallbackRow[]>('/admin/support/callbacks'),
      ]);
      setTickets(Array.isArray(ticketRes.data) ? ticketRes.data : []);
      setCallbacks(Array.isArray(callbackRes.data) ? callbackRes.data : []);
    } catch (err) {
      setErrorMsg(formatErr(err));
    } finally {
      setLoading(false);
    }
  }, [usingDevFixtures]);

  useEffect(() => {
    void loadQueues();
  }, [loadQueues]);

  const handleClaimCallback = async (callbackId: string) => {
    if (!canWrite) return;
    setClaimingId(callbackId);
    setFeedback(null);
    try {
      const res = await adminApiClient.post<{
        id: string;
        status: string;
        claimed_by_staff_id: string | null;
        claimed_at: string | null;
      }>(`/admin/support/callbacks/${encodeURIComponent(callbackId)}/claim`, {});
      setCallbacks((prev) =>
        prev.map((cb) =>
          cb.id === callbackId
            ? {
                ...cb,
                status: res.data.status,
                claimed_by_staff_id: res.data.claimed_by_staff_id,
                claimed_at: res.data.claimed_at,
              }
            : cb
        )
      );
      setFeedback({ tone: 'success', message: 'Callback claimed successfully.' });
    } catch (err) {
      setFeedback({ tone: 'error', message: formatErr(err) });
    } finally {
      setClaimingId(null);
    }
  };

  const pendingCallbacks = callbacks.filter((cb) => cb.status === 'pending').length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="CUSTOMER SUPPORT WORKSPACE"
        title="Support Desk & Callback Queue"
        description="Review live customer support tickets and atomically claim pending callback requests under support:read / support:write RBAC."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="tablist"
              aria-label="Support workspace queues"
              className="inline-flex rounded-[10px] border border-[#E2E8F0] bg-white p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'tickets'}
                onClick={() => setTab('tickets')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[7px] text-xs font-semibold cursor-pointer ${
                  tab === 'tickets' ? 'bg-[#101820] text-white' : 'text-[#475569] hover:text-[#111827]'
                }`}
              >
                <Ticket className="w-3.5 h-3.5" />
                Tickets ({tickets.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'callbacks'}
                onClick={() => setTab('callbacks')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[7px] text-xs font-semibold cursor-pointer ${
                  tab === 'callbacks'
                    ? 'bg-[#0A84FF] text-white'
                    : 'text-[#475569] hover:text-[#111827]'
                }`}
              >
                <PhoneCall className="w-3.5 h-3.5" />
                Callback Queue ({pendingCallbacks} pending)
              </button>
            </div>
            {!usingDevFixtures && (
              <button
                type="button"
                disabled={loading}
                onClick={() => void loadQueues()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] border border-[#E2E8F0] bg-white hover:border-[#0A84FF] text-xs font-semibold text-[#111827] disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            )}
          </div>
        }
      />

      {feedback && (
        <InlineFeedback
          tone={feedback.tone}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      )}

      {usingDevFixtures && (
        <EmptyState
          title="Live Support Queue Disabled in Dev Fixture Mode"
          message="Sign in with an authorized OWNER, MANAGER, or CUSTOMER_SUPPORT account to load live tickets and claim callbacks from /api/v1/admin/support/*."
        />
      )}

      {!usingDevFixtures && errorMsg && (
        <div
          role="alert"
          className="p-4 rounded-[10px] border border-[#DC2626]/30 bg-[#FEF2F2] text-xs text-[#991B1B]"
        >
          {errorMsg}
        </div>
      )}

      {!usingDevFixtures && !errorMsg && loading && (
        <div className="admin-card p-6 text-xs font-mono text-[#64748B]">
          Loading live support queues...
        </div>
      )}

      {!usingDevFixtures && !errorMsg && !loading && tab === 'tickets' && (
        <section className="admin-card overflow-hidden">
          {tickets.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#64748B] space-y-2">
              <Headphones className="w-6 h-6 mx-auto text-[#94A3B8]" />
              <p>No support tickets found in the database.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] font-mono text-[10px] uppercase tracking-[0.08em] text-[#64748B]">
                  <tr>
                    <th className="px-4 py-3">Reference</th>
                    <th className="px-4 py-3">Subject &amp; Category</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Order</th>
                    <th className="px-4 py-3">Priority / Status</th>
                    <th className="px-4 py-3">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {tickets.map((t) => (
                    <tr key={t.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3 font-mono font-semibold text-[#0A84FF] whitespace-nowrap">
                        {t.ticket_reference}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#111827]">{t.subject}</p>
                        <p className="text-[11px] text-[#64748B]">{t.category}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#111827]">{t.name}</p>
                        <p className="text-[11px] text-[#64748B]">{t.email}</p>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-[#475569]">
                        {t.order_number ?? '—'}
                      </td>
                      <td className="px-4 py-3 space-x-1.5 whitespace-nowrap">
                        <StatusBadge
                          label={t.priority}
                          tone={t.priority === 'urgent' || t.priority === 'high' ? 'warning' : 'neutral'}
                        />
                        <StatusBadge
                          label={t.status}
                          tone={t.status === 'resolved' || t.status === 'closed' ? 'success' : 'neutral'}
                        />
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-[#64748B] whitespace-nowrap">
                        {new Date(t.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {!usingDevFixtures && !errorMsg && !loading && tab === 'callbacks' && (
        <section className="admin-card overflow-hidden">
          {callbacks.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#64748B] space-y-2">
              <PhoneCall className="w-6 h-6 mx-auto text-[#94A3B8]" />
              <p>No callback requests are currently queued.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] font-mono text-[10px] uppercase tracking-[0.08em] text-[#64748B]">
                  <tr>
                    <th className="px-4 py-3">Callback ID</th>
                    <th className="px-4 py-3">Customer ID</th>
                    <th className="px-4 py-3">Notes</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Requested (IST)</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {callbacks.map((cb) => {
                    const isPending = cb.status === 'pending';
                    const claimedByMe = cb.claimed_by_staff_id === session.adminId;
                    return (
                      <tr key={cb.id} className="hover:bg-[#F8FAFC]">
                        <td className="px-4 py-3 font-mono text-[11px] text-[#111827]">
                          {cb.id.slice(0, 8)}…
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-[#475569]">
                          {cb.customer_id}
                        </td>
                        <td className="px-4 py-3 text-[#475569] max-w-xs truncate">
                          {cb.notes || '—'}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge
                            label={claimedByMe ? 'claimed (you)' : cb.status}
                            tone={isPending ? 'warning' : 'success'}
                          />
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-[#64748B] whitespace-nowrap">
                          {new Date(cb.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {isPending && canWrite ? (
                            <button
                              type="button"
                              disabled={claimingId === cb.id}
                              onClick={() => void handleClaimCallback(cb.id)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[7px] bg-[#0A84FF] hover:bg-[#0066CC] disabled:opacity-60 text-white text-[11px] font-semibold cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {claimingId === cb.id ? 'Claiming...' : 'Claim'}
                            </button>
                          ) : (
                            <span className="text-[11px] text-[#64748B]">
                              {cb.claimed_by_staff_id ? `Staff ${cb.claimed_by_staff_id}` : '—'}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
