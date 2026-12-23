import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AccountShellLayout } from '@/components/account/AccountShellLayout';
import { CloudinaryImage } from '@/components/common/CloudinaryImage';
import { useCustomerAuth } from '@/context/CustomerAuthContext';
import { apiClient, ApiClientError } from '@/lib/apiClient';
import { fetchCustomerOrders } from '@/services/customerOrdersService';
import type { CustomerOrder } from '@/types/account';

const topics = [
  ['Order-related issue', '/account/orders', 'My orders'],
  ['Delivery and tracking', '/policies#shipping', 'Shipping policy'],
  ['Returns and refunds', '/policies#returns', 'Returns policy'],
  ['Product query', '/collections/all', 'Browse product details'],
  ['Payment and COD', '/account/orders', 'Check payment status in My Orders'],
  ['Other issues', '/policies', 'All policies'],
];

interface SupportConversationRow {
  id: string;
  ticket_id: string | null;
  order_id: string | null;
  channel: string;
  status: string;
  created_at: string;
  updated_at: string;
}

interface SupportMessageRow {
  id: string;
  sender_type: string;
  body: string;
  created_at: string;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function SupportCenter() {
  const { user, isDevPreview, simulateEmpty } = useCustomerAuth();
  return (
    <AccountShellLayout
      eyebrow="CUSTOMER CARE"
      title="Help & Support"
      description="Choose a topic, view order-linked support conversations, or request a callback."
    >
      <OrderHelp key={JSON.stringify([user?.id, isDevPreview, simulateEmpty])} />
    </AccountShellLayout>
  );
}

function OrderHelp() {
  const { isAuthenticated, isDevPreview, simulateEmpty } = useCustomerAuth();
  const canUseLiveSupport = isAuthenticated && !isDevPreview;

  const [params, setParams] = useSearchParams();
  const [orders, setOrders] = useState<CustomerOrder[]>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [topic, setTopic] = useState(topics[0]);

  // Live conversations & callbacks state
  const [conversations, setConversations] = useState<SupportConversationRow[]>([]);
  const [selectedConvId, setSelectedConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<SupportMessageRow[]>([]);
  const [convMessage, setConvMessage] = useState('');
  const [callbackNotes, setCallbackNotes] = useState('');
  const [submittingConv, setSubmittingConv] = useState(false);
  const [submittingCallback, setSubmittingCallback] = useState(false);
  const [supportFeedback, setSupportFeedback] = useState<string | null>(null);
  const [supportError, setSupportError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    setFailed(false);
    fetchCustomerOrders({ isDevPreview, simulateEmpty })
      .then(({ data }) => {
        if (current) setOrders(data);
      })
      .catch(() => {
        if (current) setFailed(true);
      });
    return () => {
      current = false;
    };
  }, [isDevPreview, simulateEmpty, retry]);

  const loadConversations = useCallback(async () => {
    if (!canUseLiveSupport) return;
    try {
      const res = await apiClient.get<SupportConversationRow[]>('/customer/support/conversations');
      setConversations(Array.isArray(res.data) ? res.data : []);
    } catch {
      // Keep UI responsive without fabricating records
    }
  }, [canUseLiveSupport]);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (!canUseLiveSupport || !selectedConvId) {
      setMessages([]);
      return;
    }
    let active = true;
    apiClient
      .get<SupportMessageRow[]>(
        `/customer/support/conversations/${encodeURIComponent(selectedConvId)}/messages`
      )
      .then((res) => {
        if (active) setMessages(Array.isArray(res.data) ? res.data : []);
      })
      .catch(() => {
        if (active) setMessages([]);
      });
    return () => {
      active = false;
    };
  }, [canUseLiveSupport, selectedConvId]);

  const selected = orders?.find((order) => order.id === params.get('order'));
  const shipment = selected?.timeline?.find((stage) => stage.status === 'current');
  const selectedOrderUuid = selected && UUID_REGEX.test(selected.id) ? selected.id : null;

  const handleStartConversation = async (e: FormEvent) => {
    e.preventDefault();
    if (!canUseLiveSupport) return;
    const text = convMessage.trim();
    if (text.length < 2) {
      setSupportError('Enter at least 2 characters for your message.');
      return;
    }
    setSubmittingConv(true);
    setSupportError(null);
    setSupportFeedback(null);
    try {
      const res = await apiClient.post<SupportConversationRow>('/customer/support/conversations', {
        orderId: selectedOrderUuid,
        message: text,
        channel: 'web_chat',
      });
      setConvMessage('');
      setSupportFeedback('Support conversation started and saved.');
      await loadConversations();
      if (res.data?.id) {
        setSelectedConvId(res.data.id);
      }
    } catch (err) {
      setSupportError(
        err instanceof ApiClientError ? err.message : 'Unable to start support conversation.'
      );
    } finally {
      setSubmittingConv(false);
    }
  };

  const handleRequestCallback = async (e: FormEvent) => {
    e.preventDefault();
    if (!canUseLiveSupport) return;
    setSubmittingCallback(true);
    setSupportError(null);
    setSupportFeedback(null);
    try {
      await apiClient.post('/customer/support/callbacks', {
        conversationId: selectedConvId ?? undefined,
        orderId: selectedOrderUuid,
        notes: callbackNotes.trim() || undefined,
      });
      setCallbackNotes('');
      setSupportFeedback('Callback request queued. Our support team will claim and review it.');
    } catch (err) {
      setSupportError(
        err instanceof ApiClientError ? err.message : 'Unable to submit callback request.'
      );
    } finally {
      setSubmittingCallback(false);
    }
  };

  return (
    <div className="space-y-6 min-w-0 break-words">
      <div data-glass-filter="" className="grid gap-2 sm:grid-cols-2">
        {topics.map((entry) => (
          <button
            key={entry[0]}
            type="button"
            aria-pressed={entry === topic}
            onClick={() => setTopic(entry)}
            className="min-h-12 border border-current rounded-xl p-3 text-left aria-pressed:bg-[#134371] aria-pressed:text-white"
          >
            {entry[0]}
          </button>
        ))}
      </div>

      <section className="border-y border-[var(--border-subtle)] py-5 space-y-3">
        <h2 className="font-semibold text-lg">Your orders</h2>
        {failed ? (
          <p role="alert">
            Orders unavailable.{' '}
            <button type="button" className="underline p-3" onClick={() => setRetry((n) => n + 1)}>
              Retry
            </button>
          </p>
        ) : !orders ? (
          <p role="status">Loading orders…</p>
        ) : (
          <>
            {params.has('order') && !selected && (
              <p role="alert">That order is unavailable in this account.</p>
            )}
            {orders.length ? (
              <select
                aria-label="Order for support"
                data-glass-sort=""
                className="w-full min-h-12 rounded-xl p-2 bg-[var(--color-ice-blue)] text-[var(--color-deep-blue)]"
                value={selected?.id ?? ''}
                onChange={(e) => setParams(e.target.value ? { order: e.target.value } : {})}
              >
                <option value="">No order selected</option>
                {orders.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.orderNumber} · {o.orderStatus} · {o.items[0]?.title}
                  </option>
                ))}
              </select>
            ) : (
              <p>No orders available.</p>
            )}
          </>
        )}
        {selected && (
          <div aria-live="polite" className="space-y-3">
            {selected.items.map((item) => (
              <div key={item.id} className="flex gap-3 items-center">
                {item.publicId && (
                  <CloudinaryImage
                    publicId={item.publicId}
                    alt={item.title}
                    className="w-14 h-16 object-contain"
                    fallbackSpec={{
                      title: item.title,
                      code: item.size,
                      tone: item.tone ?? 'navy',
                      silhouette: item.silhouette ?? 'blazer',
                    }}
                  />
                )}
                <p className="min-w-0">
                  {item.title} · {item.size} · {item.colorName} × {item.quantity}
                </p>
              </div>
            ))}
            <p>
              {selected.orderNumber} · {selected.orderStatus} · Payment {selected.paymentStatus}
            </p>
            {shipment?.label && <p>Latest update · {shipment.label}</p>}
            {selected.courierName && <p>Courier · {selected.courierName}</p>}
            <Link
              className="inline-block underline py-3"
              to={'/account/orders/' + encodeURIComponent(selected.id)}
            >
              View order and tracking →
            </Link>
          </div>
        )}
      </section>

      <section aria-live="polite">
        <h2 className="text-xl font-semibold">{topic[0]}</h2>
        <Link className="inline-block underline py-3" to={topic[1]}>
          {topic[2]} →
        </Link>
      </section>

      {canUseLiveSupport ? (
        <section className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 space-y-5">
          <div className="space-y-1">
            <h2 className="font-editorial text-lg font-bold text-[var(--color-deep-blue)]">
              Support Conversations &amp; Callback Queue
            </h2>
            <p className="text-xs text-[var(--ink-secondary)]">
              Start an order-aware conversation or request a callback from the VIDEYA support team.
            </p>
          </div>

          {supportFeedback && (
            <p
              role="status"
              className="p-3 rounded-arch bg-emerald-50 border border-emerald-200 text-xs text-emerald-800"
            >
              {supportFeedback}
            </p>
          )}
          {supportError && (
            <p
              role="alert"
              className="p-3 rounded-arch bg-red-50 border border-red-200 text-xs text-red-800"
            >
              {supportError}
            </p>
          )}

          <div className="grid gap-5 lg:grid-cols-2">
            <form onSubmit={(e) => void handleStartConversation(e)} className="space-y-3">
              <label
                htmlFor="support-conv-message"
                className="block font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--color-deep-blue)]"
              >
                New Support Message{selected ? ` · #${selected.orderNumber}` : ''}
              </label>
              <textarea
                id="support-conv-message"
                rows={3}
                maxLength={2000}
                value={convMessage}
                onChange={(e) => setConvMessage(e.target.value)}
                placeholder="Describe your question or issue..."
                className="w-full p-3 border border-[var(--border-strong)] rounded-arch text-xs bg-white"
              />
              <button
                type="submit"
                disabled={submittingConv}
                className="min-h-[40px] px-4 py-2 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] disabled:opacity-60 text-white font-mono text-[11px] font-semibold uppercase tracking-[0.12em] rounded-arch cursor-pointer"
              >
                {submittingConv ? 'Sending...' : 'Start Conversation'}
              </button>
            </form>

            <form onSubmit={(e) => void handleRequestCallback(e)} className="space-y-3">
              <label
                htmlFor="support-callback-notes"
                className="block font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--color-deep-blue)]"
              >
                Request a Callback
              </label>
              <textarea
                id="support-callback-notes"
                rows={3}
                maxLength={1000}
                value={callbackNotes}
                onChange={(e) => setCallbackNotes(e.target.value)}
                placeholder="Preferred time window or brief callback note..."
                className="w-full p-3 border border-[var(--border-strong)] rounded-arch text-xs bg-white"
              />
              <button
                type="submit"
                disabled={submittingCallback}
                className="min-h-[40px] px-4 py-2 border border-[var(--color-deep-blue)] text-[var(--color-deep-blue)] hover:bg-[var(--color-deep-blue)] hover:text-white disabled:opacity-60 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] rounded-arch cursor-pointer"
              >
                {submittingCallback ? 'Queueing...' : 'Request Callback'}
              </button>
            </form>
          </div>

          <div className="pt-4 border-t border-[var(--border-subtle)] space-y-3">
            <h3 className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--ink-muted)]">
              Your Conversations ({conversations.length})
            </h3>
            {conversations.length === 0 ? (
              <p className="text-xs text-[var(--ink-secondary)]">No conversations started yet.</p>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                <div className="space-y-2">
                  {conversations.map((conv) => (
                    <button
                      key={conv.id}
                      type="button"
                      onClick={() => setSelectedConvId(conv.id)}
                      className={`w-full text-left p-3 rounded-arch border text-xs cursor-pointer ${
                        selectedConvId === conv.id
                          ? 'border-[var(--color-deep-blue)] bg-[var(--color-ice-blue)]/50'
                          : 'border-[var(--border-subtle)] hover:border-[var(--color-deep-blue)]'
                      }`}
                    >
                      <span className="font-mono text-[10px] uppercase text-[var(--color-fuchsia)] font-semibold block">
                        {conv.status} · {conv.channel}
                      </span>
                      <span className="text-[11px] text-[var(--ink-secondary)]">
                        {new Date(conv.updated_at).toLocaleString('en-IN', {
                          timeZone: 'Asia/Kolkata',
                        })}
                      </span>
                    </button>
                  ))}
                </div>
                {selectedConvId && (
                  <div className="p-3 rounded-arch border border-[var(--border-subtle)] bg-[var(--color-ice-blue)]/25 space-y-2">
                    <p className="font-mono text-[10px] uppercase font-bold text-[var(--color-deep-blue)]">
                      Conversation Messages
                    </p>
                    {messages.length === 0 ? (
                      <p className="text-xs text-[var(--ink-secondary)]">No messages available.</p>
                    ) : (
                      <ol className="space-y-2 text-xs">
                        {messages.map((m) => (
                          <li key={m.id} className="p-2 rounded bg-white border border-[var(--border-subtle)]">
                            <strong className="uppercase font-mono text-[10px] text-[var(--color-fuchsia)] mr-1.5">
                              {m.sender_type}
                            </strong>
                            <span>{m.body}</span>
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      ) : (
        <p className="text-sm">
          Sign in to start live support conversations or request a callback.
        </p>
      )}
    </div>
  );
}
