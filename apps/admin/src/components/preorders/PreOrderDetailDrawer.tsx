import { useEffect, useState } from 'react';
import { Edit3, Loader2, ShieldAlert, Users, X } from 'lucide-react';
import { StatusBadge } from '@/components/common/AdminPrimitives';
import {
  InlineFeedback,
  MediaThumb,
  ModalPortal,
} from '@/components/common/CommercePrimitives';
import { formatIstWindowLabel } from '@/components/collections/merchandisingHelpers';
import {
  maskCustomerEmailForOps,
  preOrderStatusTone,
} from '@/components/preorders/preOrderHelpers';
import type { PreOrderCampaign, PreOrderCustomerRecord } from '@/types/admin';
import { formatInr } from '@/utils/format';

export function PreOrderDetailDrawer({
  campaign,
  canWrite,
  loadCustomers,
  onClose,
  onEdit,
}: {
  campaign: PreOrderCampaign;
  canWrite: boolean;
  loadCustomers: (preOrderId: string) => Promise<PreOrderCustomerRecord[]>;
  onClose: () => void;
  onEdit: (campaign: PreOrderCampaign) => void;
}) {
  const [reservations, setReservations] = useState<PreOrderCustomerRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    loadCustomers(campaign.id)
      .then((rows) => {
        if (active) setReservations(rows);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to fetch reservation ledger.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [campaign.id, loadCustomers]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const pct =
    campaign.maxQuantityLimit > 0
      ? Math.min(100, Math.round((campaign.reservedQty / campaign.maxQuantityLimit) * 100))
      : 0;

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Pre-order dossier ${campaign.productName}`}
        data-testid="preorder-detail-drawer"
        onClick={onClose}
        className="fixed inset-0 z-50 flex justify-end bg-[#101820]/55 backdrop-blur-[2px]"
      >
        <aside
          onClick={(e) => e.stopPropagation()}
          className="flex h-full w-full max-w-2xl flex-col overflow-y-auto border-l border-[#E2E8F0] bg-white shadow-2xl"
        >
          <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-[#E2E8F0] bg-white/95 px-5 py-4 backdrop-blur-xs">
            <div className="flex min-w-0 items-center gap-3">
              <MediaThumb src={campaign.imageUrl} alt={campaign.productName} sizeClass="h-12 w-12" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#0A84FF]">
                    {campaign.skuPrefix}
                  </span>
                  <StatusBadge
                    label={campaign.status}
                    tone={preOrderStatusTone(campaign.status)}
                  />
                  <StatusBadge
                    label={campaign.enabled ? 'ENABLED' : 'DISABLED'}
                    tone={campaign.enabled ? 'success' : 'neutral'}
                  />
                </div>
                <h2 className="mt-0.5 truncate text-lg font-bold text-[#111827]">
                  {campaign.productName}
                </h2>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close pre-order detail drawer"
              className="rounded-lg border border-[#E2E8F0] p-2 text-[#64748B] hover:bg-[#F8FAFC] cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 space-y-5 p-5 text-xs">
            <section className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-bold uppercase text-[#64748B]">
                  Allocation & Pricing Posture
                </span>
                <span className="font-mono text-sm font-bold text-[#111827]">
                  {formatInr(campaign.preOrderPriceInr)}
                </span>
              </div>
              <div className="space-y-1">
                <div className="flex justify-between font-mono text-[11px]">
                  <span>Reserved Quota</span>
                  <strong>
                    {campaign.reservedQty} / {campaign.maxQuantityLimit} units ({pct}%)
                  </strong>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
                  <div className="h-full rounded-full bg-[#0A84FF]" style={{ width: `${pct}%` }} />
                </div>
              </div>
              <dl className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-3">
                <div className="rounded-lg border border-[#E2E8F0] bg-white p-2.5">
                  <dt className="text-[10px] text-[#64748B]">Open (IST)</dt>
                  <dd className="mt-0.5 font-mono text-[11px] font-semibold text-[#111827]">
                    {formatIstWindowLabel(campaign.openDateIst)}
                  </dd>
                </div>
                <div className="rounded-lg border border-[#E2E8F0] bg-white p-2.5">
                  <dt className="text-[10px] text-[#64748B]">Close (IST)</dt>
                  <dd className="mt-0.5 font-mono text-[11px] font-semibold text-[#111827]">
                    {formatIstWindowLabel(campaign.closeDateIst)}
                  </dd>
                </div>
                <div className="rounded-lg border border-[#E2E8F0] bg-white p-2.5">
                  <dt className="text-[10px] text-[#64748B]">Est. Dispatch</dt>
                  <dd className="mt-0.5 font-mono text-[11px] font-semibold text-[#111827]">
                    {campaign.estimatedDispatchDateIst}
                  </dd>
                </div>
              </dl>
              {campaign.notes && (
                <p className="text-[11px] leading-relaxed text-[#475569]">{campaign.notes}</p>
              )}
            </section>

            <section className="rounded-xl border border-[#E2E8F0] bg-white p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase text-[#64748B]">
                  <Users className="h-3.5 w-3.5 text-[#0A84FF]" aria-hidden="true" />
                  Customer Reservations (`GET /admin/pre-orders/:id/customers`)
                </h3>
              </div>

              {loading ? (
                <div className="flex items-center justify-center gap-2 py-6 text-[#64748B]">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Loading customer reservations...
                </div>
              ) : error ? (
                <InlineFeedback tone="error" message={error} />
              ) : reservations.length === 0 ? (
                <p className="py-4 text-center text-[#64748B]">
                  No reservations recorded yet for this pre-order allocation.
                </p>
              ) : (
                <ul className="divide-y divide-[#F1F5F9]">
                  {reservations.map((r) => (
                    <li key={r.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <p className="font-semibold text-[#111827]">
                          {r.customerName} · <span className="font-mono">{r.orderNumber}</span>
                        </p>
                        <p className="font-mono text-[11px] text-[#64748B]">
                          {maskCustomerEmailForOps(r.customerEmail)} · Size {r.size} × {r.quantity} ·{' '}
                          {r.reservedAtIst}
                        </p>
                      </div>
                      <StatusBadge
                        label={r.fulfillmentStatus.replace(/_/g, ' ')}
                        tone={r.fulfillmentStatus === 'cancelled' ? 'error' : 'accent'}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <div className="flex items-start gap-2 rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-3 text-[11px] text-[#64748B]">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#0A84FF]" aria-hidden="true" />
              <span>
                Customer emails are masked in pre-order views, and payment capture / Cashfree refund
                reconciliation stay governed exclusively by backend order APIs.
              </span>
            </div>
          </div>

          {canWrite && (
            <div className="sticky bottom-0 flex justify-end border-t border-[#E2E8F0] bg-white px-5 py-3.5">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEdit(campaign);
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0A84FF] px-4 text-xs font-semibold text-white hover:bg-[#006FE0] cursor-pointer"
              >
                <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                Edit Pre-Order Campaign
              </button>
            </div>
          )}
        </aside>
      </div>
    </ModalPortal>
  );
}
