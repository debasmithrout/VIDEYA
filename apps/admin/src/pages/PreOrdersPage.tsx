import { FormEvent, useMemo, useState } from 'react';
import { Clock, Edit3, Plus, ShieldAlert, Users, X } from 'lucide-react';
import {
  EmptyState,
  PageHeader,
  PermissionRequired,
  StatCard,
  StatusBadge,
} from '@/components/common/AdminPrimitives';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { useAdminStore } from '@/context/AdminStoreContext';
import type { PreOrderCampaign, PreOrderStatus } from '@/types/admin';
import { formatInr } from '@/utils/format';

const PREORDER_STATUSES: PreOrderStatus[] = [
  'Draft',
  'Scheduled',
  'Open',
  'Sold Out',
  'Closed',
  'Fulfillment',
  'Completed',
  'Cancelled',
];

function statusTone(status: PreOrderStatus): 'navy' | 'fuchsia' | 'ice' | 'neutral' {
  if (status === 'Open' || status === 'Sold Out' || status === 'Cancelled') return 'fuchsia';
  if (status === 'Scheduled' || status === 'Fulfillment') return 'navy';
  return 'ice';
}

export function PreOrdersPage() {
  return (
    <PermissionRequired permission="preorders:read">
      <PreOrdersContent />
    </PermissionRequired>
  );
}

function PreOrdersContent() {
  const { hasPermission } = useAdminAuth();
  const {
    preOrders,
    preOrderCustomers,
    products,
    savePreOrder,
    setPreOrderStatus,
    togglePreOrderEnabled,
  } = useAdminStore();

  const canWrite = hasPermission('preorders:write');
  const [statusFilter, setStatusFilter] = useState<'all' | PreOrderStatus>('all');
  const [editing, setEditing] = useState<{ campaign: PreOrderCampaign; isNew: boolean } | null>(null);
  const [customersModalId, setCustomersModalId] = useState<string | null>(null);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const metrics = useMemo(() => {
    const openCount = preOrders.filter((p) => p.status === 'Open').length;
    const totalReserved = preOrders.reduce((s, p) => s + p.reservedQty, 0);
    const totalPending = preOrders.reduce((s, p) => s + p.pendingQty, 0);
    const totalFulfilled = preOrders.reduce((s, p) => s + p.fulfilledQty, 0);
    return { openCount, totalReserved, totalPending, totalFulfilled };
  }, [preOrders]);

  const filtered = useMemo(
    () =>
      preOrders.filter((c) => (statusFilter === 'all' ? true : c.status === statusFilter)),
    [preOrders, statusFilter]
  );

  const openCreateModal = () => {
    if (!canWrite) return;
    setFormErr(null);
    setEditing({
      isNew: true,
      campaign: {
        id: `pre-${Date.now()}`,
        productId: products[0]?.id ?? null,
        productName: products[0]?.name ? `${products[0].name} — Pre-Order Batch` : '',
        skuPrefix: products[0]?.skuPrefix ? `${products[0].skuPrefix}-PRE` : 'VDY-PRE-01',
        isNewDraft: false,
        imageUrl: '/images/drop-01.jpg',
        preOrderPriceInr: products[0]?.salePriceInr ?? products[0]?.regularPriceInr ?? 14990,
        openDateIst: '2026-12-05T10:00',
        closeDateIst: '2026-12-20T23:59',
        estimatedDispatchDateIst: '2027-01-05',
        maxQuantityLimit: 50,
        reservedQty: 0,
        fulfilledQty: 0,
        pendingQty: 0,
        enabled: true,
        status: 'Draft',
        notes: '',
      },
    });
  };

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    if (!editing || !canWrite) return;
    const c = editing.campaign;
    if (!c.productName.trim()) {
      setFormErr('Product or draft name is required.');
      return;
    }
    if (c.preOrderPriceInr <= 0 || c.maxQuantityLimit <= 0) {
      setFormErr('Pre-order price and available limit must exceed 0.');
      return;
    }
    if (c.closeDateIst <= c.openDateIst) {
      setFormErr('Pre-order closing date/time must be after opening date/time (IST).');
      return;
    }
    savePreOrder(c, editing.isNew);
    setFeedback(`${editing.isNew ? 'Created' : 'Updated'} pre-order "${c.productName}".`);
    setEditing(null);
  };

  const selectedReservations = useMemo(() => {
    if (!customersModalId) return [];
    return preOrderCustomers.filter((r) => r.preOrderId === customersModalId);
  }, [customersModalId, preOrderCustomers]);

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="FUTURE DROPS & ALLOCATION"
        title="Pre-Order Management"
        description="Configure upcoming pre-order allocations across all 8 operational states (`Draft` through `Completed`/`Cancelled`) separately from ready warehouse inventory."
        actions={
          canWrite && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#DB0D75] hover:bg-[#134371] text-white font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-sharp cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Create Pre-Order
            </button>
          )
        }
      />

      <div className="p-3.5 bg-white border border-[var(--border-subtle)] rounded-arch flex items-start gap-2.5 text-xs">
        <ShieldAlert className="w-4 h-4 text-[#DB0D75] shrink-0 mt-0.5" />
        <span>
          Stock Isolation Notice: Pre-order limits do not draw from ready warehouse inventory. Reservation locking and payment capture follow the backend developer API rules.
        </span>
      </div>

      {feedback && (
        <div className="bg-white border-l-4 border-[#DB0D75] px-4 py-3 text-xs font-medium flex items-center justify-between">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="font-mono text-[10px] uppercase text-[#DB0D75]"
          >
            DISMISS
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Open Pre-Orders"
          value={metrics.openCount}
          accent
          icon={<Clock className="w-4 h-4" />}
        />
        <StatCard label="Reserved Units" value={metrics.totalReserved} subtext="Committed allocations" />
        <StatCard label="Pending Dispatch" value={metrics.totalPending} accent={metrics.totalPending > 0} />
        <StatCard label="Fulfilled Units" value={metrics.totalFulfilled} />
      </div>

      {/* Status Filter Pills */}
      <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-3 flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setStatusFilter('all')}
          className={`px-3 py-1.5 font-mono text-[10px] uppercase rounded-sharp border cursor-pointer ${
            statusFilter === 'all'
              ? 'bg-[#DB0D75] border-[#DB0D75] text-white font-bold'
              : 'bg-white border-[var(--border-subtle)] text-[#134371]'
          }`}
        >
          All States ({preOrders.length})
        </button>
        {PREORDER_STATUSES.map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1.5 font-mono text-[10px] uppercase rounded-sharp border cursor-pointer ${
              statusFilter === st
                ? 'bg-[#134371] border-[#134371] text-white font-bold'
                : 'bg-white border-[var(--border-subtle)] text-[#134371]'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      {/* Pre-Order Table */}
      <div className="bg-white border border-[var(--border-subtle)] rounded-arch overflow-hidden card-elevation">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#134371] text-white font-mono text-[10px] uppercase tracking-[0.12em]">
              <tr>
                <th className="py-3 px-4">Campaign / SKU</th>
                <th className="py-3 px-3">Price</th>
                <th className="py-3 px-3">Window (IST)</th>
                <th className="py-3 px-3">Est. Dispatch</th>
                <th className="py-3 px-3">Reserved / Limit</th>
                <th className="py-3 px-3">Fulfilled / Pending</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-4">
                    <EmptyState
                      title="No Matching Pre-Order Campaigns"
                      message="Create a pre-order campaign or adjust your status filter."
                    />
                  </td>
                </tr>
              ) : (
                filtered.map((po) => (
                <tr key={po.id} className="hover:bg-[#D8E2EB]/25">
                  <td className="py-3 px-4">
                    <p className="font-semibold text-[#134371]">{po.productName}</p>
                    <p className="font-mono text-[10px] text-[var(--ink-muted)]">
                      {po.skuPrefix} · {po.isNewDraft ? 'NEW DRAFT' : `LINKED (${po.productId})`}
                    </p>
                  </td>
                  <td className="py-3 px-3 font-mono font-bold">{formatInr(po.preOrderPriceInr)}</td>
                  <td className="py-3 px-3 font-mono text-[10px] whitespace-nowrap">
                    <div>Open: {po.openDateIst.replace('T', ' ')}</div>
                    <div>Close: {po.closeDateIst.replace('T', ' ')}</div>
                  </td>
                  <td className="py-3 px-3 font-mono text-[11px]">{po.estimatedDispatchDateIst}</td>
                  <td className="py-3 px-3 font-mono">
                    <strong>{po.reservedQty}</strong> / {po.maxQuantityLimit}
                  </td>
                  <td className="py-3 px-3 font-mono text-[11px]">
                    {po.fulfilledQty} shipped · {po.pendingQty} pending
                  </td>
                  <td className="py-3 px-3">
                    {canWrite ? (
                      <select
                        aria-label={`Change status for ${po.productName}`}
                        value={po.status}
                        onChange={(e) => setPreOrderStatus(po.id, e.target.value as PreOrderStatus)}
                        className="px-2 py-1 border border-[var(--border-strong)] bg-white font-mono text-[10px] uppercase rounded-sharp"
                      >
                        {PREORDER_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <StatusBadge label={po.status} tone={statusTone(po.status)} />
                    )}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setCustomersModalId(po.id)}
                        title="View Pre-Order Reservations"
                        className="p-1.5 border border-[var(--border-subtle)] hover:border-[#DB0D75] rounded-sharp cursor-pointer"
                      >
                        <Users className="w-3.5 h-3.5" />
                      </button>
                      {canWrite && (
                        <>
                          <button
                            type="button"
                            onClick={() => togglePreOrderEnabled(po.id, !po.enabled)}
                            className={`px-2 py-1 font-mono text-[10px] uppercase rounded-sharp border cursor-pointer ${
                              po.enabled
                                ? 'bg-[#134371] text-white border-[#134371]'
                                : 'bg-white text-[#134371] border-[var(--border-subtle)]'
                            }`}
                          >
                            {po.enabled ? 'Enabled' : 'Disabled'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setFormErr(null);
                              setEditing({ campaign: { ...po }, isNew: false });
                            }}
                            aria-label={`Edit pre-order ${po.productName}`}
                            className="p-1.5 border border-[var(--border-subtle)] hover:border-[#DB0D75] rounded-sharp cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Reservations Modal */}
      {customersModalId && (
        <div className="fixed inset-0 z-50 bg-[#134371]/60 flex items-center justify-center p-4">
          <div className="bg-white border border-[#134371] rounded-arch max-w-xl w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
              <h2 className="text-lg font-bold text-[#134371] uppercase">
                Pre-Order Customer Reservations
              </h2>
              <button type="button" onClick={() => setCustomersModalId(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            {selectedReservations.length === 0 ? (
              <p className="text-xs text-[var(--ink-secondary)]">
                No customer reservations recorded yet for this pre-order campaign.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)] text-xs">
                {selectedReservations.map((r) => (
                  <div key={r.id} className="py-2.5 flex items-center justify-between">
                    <div>
                      <p className="font-semibold text-[#134371]">
                        {r.customerName} ({r.orderNumber})
                      </p>
                      <p className="font-mono text-[10px] text-[var(--ink-muted)]">
                        {r.customerEmail} · Size {r.size} × {r.quantity} · {r.reservedAtIst}
                      </p>
                    </div>
                    <StatusBadge label={r.fulfillmentStatus.replace(/_/g, ' ')} tone="navy" />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Create / Edit Pre-Order Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-[#134371]/65 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSave}
            className="bg-white border border-[#134371] rounded-arch max-w-2xl w-full p-6 space-y-4 shadow-2xl my-auto"
          >
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
              <h2 className="text-lg font-bold text-[#134371] uppercase">
                {editing.isNew ? 'Create Pre-Order Campaign' : 'Edit Pre-Order Campaign'}
              </h2>
              <button type="button" onClick={() => setEditing(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>

            {formErr && (
              <div className="p-2.5 bg-[#DB0D75]/10 border border-[#DB0D75] text-[#DB0D75] text-xs font-semibold">
                {formErr}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="flex items-center gap-2 sm:col-span-2">
                <input
                  type="checkbox"
                  checked={editing.campaign.isNewDraft}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      campaign: {
                        ...editing.campaign,
                        isNewDraft: e.target.checked,
                        productId: e.target.checked ? null : products[0]?.id ?? null,
                      },
                    })
                  }
                />
                <span className="font-mono text-xs uppercase">
                  Create as New Unreleased Product Draft (not linked to ready catalog)
                </span>
              </label>

              {!editing.campaign.isNewDraft && (
                <label className="space-y-1 sm:col-span-2">
                  <span className="font-mono text-[10px] uppercase">Select Existing Product</span>
                  <select
                    value={editing.campaign.productId ?? ''}
                    onChange={(e) => {
                      const prod = products.find((p) => p.id === e.target.value);
                      setEditing({
                        ...editing,
                        campaign: {
                          ...editing.campaign,
                          productId: e.target.value,
                          productName: prod ? `${prod.name} — Pre-Order` : editing.campaign.productName,
                          skuPrefix: prod ? `${prod.skuPrefix}-PRE` : editing.campaign.skuPrefix,
                        },
                      });
                    }}
                    className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.skuPrefix})
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label className="space-y-1">
                <span className="font-mono text-[10px] uppercase">Pre-Order Title *</span>
                <input
                  required
                  value={editing.campaign.productName}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      campaign: { ...editing.campaign, productName: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp"
                />
              </label>
              <label className="space-y-1">
                <span className="font-mono text-[10px] uppercase">Image / Media URL</span>
                <input
                  value={editing.campaign.imageUrl}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      campaign: { ...editing.campaign, imageUrl: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="font-mono text-[10px] uppercase">Pre-Order Price (INR) *</span>
                <input
                  type="number"
                  min={1}
                  required
                  value={editing.campaign.preOrderPriceInr}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      campaign: { ...editing.campaign, preOrderPriceInr: Number(e.target.value) || 0 },
                    })
                  }
                  className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="font-mono text-[10px] uppercase">Available Qty Limit *</span>
                <input
                  type="number"
                  min={1}
                  required
                  value={editing.campaign.maxQuantityLimit}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      campaign: { ...editing.campaign, maxQuantityLimit: Number(e.target.value) || 0 },
                    })
                  }
                  className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="font-mono text-[10px] uppercase">Opening Date & Time (IST)</span>
                <input
                  type="datetime-local"
                  value={editing.campaign.openDateIst}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      campaign: { ...editing.campaign, openDateIst: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="font-mono text-[10px] uppercase">Closing Date & Time (IST)</span>
                <input
                  type="datetime-local"
                  value={editing.campaign.closeDateIst}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      campaign: { ...editing.campaign, closeDateIst: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="font-mono text-[10px] uppercase">Est. Dispatch Date (IST)</span>
                <input
                  type="date"
                  value={editing.campaign.estimatedDispatchDateIst}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      campaign: { ...editing.campaign, estimatedDispatchDateIst: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="font-mono text-[10px] uppercase">Operational State</span>
                <select
                  value={editing.campaign.status}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      campaign: { ...editing.campaign, status: e.target.value as PreOrderStatus },
                    })
                  }
                  className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp uppercase font-mono"
                >
                  {PREORDER_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="pt-3 flex justify-end gap-2 border-t border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 border border-[var(--border-strong)] font-mono text-xs uppercase rounded-sharp"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 bg-[#DB0D75] hover:bg-[#134371] text-white font-mono text-xs font-semibold uppercase rounded-sharp cursor-pointer"
              >
                Save Pre-Order
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
