import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AccountShellLayout } from '@/components/account/AccountShellLayout';
import { CloudinaryImage } from '@/components/common/CloudinaryImage';
import { useCustomerAuth } from '@/context/CustomerAuthContext';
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

export function SupportCenter() {
  const { user, isDevPreview, simulateEmpty } = useCustomerAuth();
  return <AccountShellLayout eyebrow="CUSTOMER CARE" title="Help & Support"
    description="Choose a topic or find help for a specific purchase.">
    <OrderHelp key={JSON.stringify([user?.id, isDevPreview, simulateEmpty])} />
  </AccountShellLayout>;
}

function OrderHelp() {
  const { isDevPreview, simulateEmpty } = useCustomerAuth();
  const [params, setParams] = useSearchParams();
  const [orders, setOrders] = useState<CustomerOrder[]>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [topic, setTopic] = useState(topics[0]);
  useEffect(() => {
    let current = true;
    setFailed(false);
    fetchCustomerOrders({ isDevPreview, simulateEmpty })
      .then(({ data }) => { if (current) setOrders(data); })
      .catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [isDevPreview, simulateEmpty, retry]);

  const selected = orders?.find(order => order.id === params.get('order'));
  const shipment = selected?.timeline?.find(stage => stage.status === 'current');
  return <div className="space-y-6 min-w-0 break-words">
    <div data-glass-filter="" className="grid gap-2 sm:grid-cols-2">
      {topics.map(entry => <button key={entry[0]} aria-pressed={entry === topic}
        onClick={() => setTopic(entry)}
        className="min-h-12 border border-current rounded-xl p-3 text-left aria-pressed:bg-[#134371] aria-pressed:text-white">
        {entry[0]}
      </button>)}
    </div>
    <section className="border-y border-[var(--border-subtle)] py-5 space-y-3">
      <h2 className="font-semibold text-lg">Your orders</h2>
      {failed ? <p role="alert">Orders unavailable. <button className="underline p-3" onClick={() => setRetry(n => n + 1)}>Retry</button></p>
        : !orders ? <p role="status">Loading orders…</p> : <>
          {params.has('order') && !selected && <p role="alert">That order is unavailable in this account.</p>}
          {orders.length ? <select aria-label="Order for support" data-glass-sort=""
            className="w-full min-h-12 rounded-xl p-2 bg-[var(--color-ice-blue)] text-[var(--color-deep-blue)]"
            value={selected?.id ?? ''} onChange={e => setParams(e.target.value ? { order: e.target.value } : {})}>
            <option value="">No order selected</option>
            {orders.map(o => <option key={o.id} value={o.id}>{o.orderNumber} · {o.orderStatus} · {o.items[0]?.title}</option>)}
          </select> : <p>No orders available.</p>}
        </>}
      {selected && <div aria-live="polite" className="space-y-3">
        {selected.items.map(item => <div key={item.id} className="flex gap-3 items-center">
          {item.publicId && <CloudinaryImage publicId={item.publicId} alt={item.title}
            className="w-14 h-16 object-contain" fallbackSpec={{ title: item.title, code: item.size,
              tone: item.tone ?? 'navy', silhouette: item.silhouette ?? 'blazer' }} />}
          <p className="min-w-0">{item.title} · {item.size} · {item.colorName} × {item.quantity}</p>
        </div>)}
        <p>{selected.orderNumber} · {selected.orderStatus} · Payment {selected.paymentStatus}</p>
        {shipment?.label && <p>Latest update · {shipment.label}</p>}
        {selected.courierName && <p>Courier · {selected.courierName}</p>}
        <Link className="inline-block underline py-3" to={'/account/orders/' + encodeURIComponent(selected.id)}>View order and tracking →</Link>
      </div>}
    </section>
    <section aria-live="polite">
      <h2 className="text-xl font-semibold">{topic[0]}</h2>
      <Link className="inline-block underline py-3" to={topic[1]}>{topic[2]} →</Link>
      <p className="text-sm">AI chat, agent escalation and callbacks are unavailable. No request has been sent.</p>
    </section>
  </div>;
}
