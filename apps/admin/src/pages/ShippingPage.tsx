import { useState } from 'react';
import { Truck } from 'lucide-react';
import { PageHeader, PermissionRequired, StatusBadge } from '@/components/common/AdminPrimitives';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { useAdminStore } from '@/context/AdminStoreContext';

export function ShippingPage() {
  return (
    <PermissionRequired permission="shipping:read">
      <ShippingContent />
    </PermissionRequired>
  );
}

function ShippingContent() {
  const { hasPermission } = useAdminAuth();
  const { shipments, manifestShipment } = useAdminStore();
  const canWrite = hasPermission('shipping:write');
  const [manifestingId, setManifestingId] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="SHIPROCKET LOGISTICS ADAPTER"
        title="Shipping & Dispatch Tracking"
        description="Track courier dispatch readiness and Shiprocket delivery statuses. Live AWB manifest calls execute strictly through backend `/api/v1/admin/shipping/*` webhooks."
      />

      <div className="p-3.5 bg-white border border-[var(--border-subtle)] rounded-arch flex items-start gap-2.5 text-xs">
        <Truck className="w-4 h-4 text-[#DB0D75] shrink-0 mt-0.5" />
        <span>
          Integration Boundary: Live courier AWB allocation executes via <code>POST /api/v1/admin/shipping/manifest</code> and webhook updates.
        </span>
      </div>

      {actionMsg && (
        <div className="bg-white border-l-4 border-[#DB0D75] px-4 py-3 text-xs font-medium flex justify-between">
          <span>{actionMsg}</span>
          <button
            type="button"
            onClick={() => setActionMsg(null)}
            className="font-mono text-[10px] text-[#DB0D75] cursor-pointer"
          >
            DISMISS
          </button>
        </div>
      )}

      <div className="bg-white border border-[var(--border-subtle)] rounded-arch overflow-hidden card-elevation">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#134371] text-white font-mono text-[10px] uppercase tracking-[0.12em]">
              <tr>
                <th className="py-3 px-4">Order #</th>
                <th className="py-3 px-3">Customer / City</th>
                <th className="py-3 px-3">Courier</th>
                <th className="py-3 px-3">Tracking Ref</th>
                <th className="py-3 px-3">Dispatch Status</th>
                <th className="py-3 px-3">Delivery Status</th>
                <th className="py-3 px-4">Backend Note &amp; Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {shipments.map((s) => (
                <tr key={s.id} className="hover:bg-[#D8E2EB]/25">
                  <td className="py-3 px-4 font-mono font-bold text-[#134371]">#{s.orderNumber}</td>
                  <td className="py-3 px-3">
                    <p className="font-semibold">{s.customerName}</p>
                    <p className="font-mono text-[10px] text-[var(--ink-muted)]">{s.destinationCity}</p>
                  </td>
                  <td className="py-3 px-3">{s.courierName}</td>
                  <td className="py-3 px-3 font-mono text-[11px]">
                    {s.trackingNumber || 'Awaiting Backend Manifest'}
                  </td>
                  <td className="py-3 px-3">
                    <StatusBadge
                      label={s.dispatchStatus.replace(/_/g, ' ')}
                      tone={s.dispatchStatus === 'dispatched' ? 'ice' : 'fuchsia'}
                    />
                  </td>
                  <td className="py-3 px-3">
                    <StatusBadge
                      label={s.deliveryStatus.replace(/_/g, ' ')}
                      tone={s.deliveryStatus === 'delivered' ? 'navy' : 'neutral'}
                    />
                  </td>
                  <td className="py-3 px-4 text-[11px] text-[var(--ink-secondary)] space-y-1.5">
                    <p>{s.syncNote}</p>
                    {canWrite && s.dispatchStatus === 'pending_pickup' && (
                      <button
                        type="button"
                        disabled={manifestingId === s.orderId}
                        onClick={async () => {
                          setManifestingId(s.orderId);
                          setActionMsg(null);
                          try {
                            await manifestShipment(s.orderId, { preferredCourier: s.courierName });
                            setActionMsg(`Manifest queued/created for #${s.orderNumber}.`);
                          } catch (err) {
                            setActionMsg(
                              err instanceof Error
                                ? err.message
                                : 'Shiprocket manifest request failed.'
                            );
                          } finally {
                            setManifestingId(null);
                          }
                        }}
                        className="px-3 py-1 bg-[#134371] hover:bg-[#DB0D75] disabled:opacity-60 text-white font-mono text-[10px] uppercase rounded-sharp cursor-pointer"
                      >
                        {manifestingId === s.orderId ? 'Manifesting...' : 'Create Manifest'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
