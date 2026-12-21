import { AlertCircle, ArrowRight, Truck } from 'lucide-react';
import { SectionCard, StatusBadge } from '@/components/common/AdminPrimitives';
import { getShipmentExceptionReason } from '@/components/shipping/shippingDisplayHelpers';
import type { ShipmentRecord } from '@/types/admin';

export function ShipmentAttentionQueue({
  shipments,
  canWriteShipping,
  onInspectShipment,
  onRequestManifest,
}: {
  shipments: ShipmentRecord[];
  canWriteShipping: boolean;
  onInspectShipment: (shipment: ShipmentRecord) => void;
  onRequestManifest: (shipment: ShipmentRecord) => void;
}) {
  const exceptions = shipments
    .map((shipment) => ({
      shipment,
      reason: getShipmentExceptionReason(shipment),
    }))
    .filter(
      (
        entry
      ): entry is {
        shipment: ShipmentRecord;
        reason: NonNullable<ReturnType<typeof getShipmentExceptionReason>>;
      } => entry.reason !== null
    );

  if (exceptions.length === 0) return null;

  return (
    <SectionCard
      title="Pickup & Delivery Attention Queue"
      action={
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D97706]">
          <AlertCircle className="w-4 h-4" />
          {exceptions.length} Attention Needed
        </span>
      }
    >
      <p className="text-xs text-[#64748B] mb-3">
        Shipments awaiting Shiprocket manifest, missing AWB tracking, or flagged RTO / cancelled.
      </p>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {exceptions.map(({ shipment, reason }) => (
          <div
            key={shipment.id}
            data-testid={`shipment-attention-${shipment.id}`}
            className="p-3.5 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] flex flex-col justify-between gap-3"
          >
            <div className="space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-mono font-bold text-xs text-[#111827]">
                    #{shipment.orderNumber}
                  </p>
                  <p className="text-[11px] text-[#64748B]">
                    {shipment.customerName} · {shipment.destinationCity}
                  </p>
                </div>
                <StatusBadge label={reason.label} tone={reason.tone} />
              </div>

              <p className="text-[11px] text-[#475569]">
                Courier: <strong>{shipment.courierName || 'Unassigned'}</strong>
                {shipment.trackingNumber ? ` · AWB ${shipment.trackingNumber}` : ' · No AWB yet'}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E2E8F0]">
              <button
                type="button"
                onClick={() => onInspectShipment(shipment)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0A84FF] hover:underline cursor-pointer"
              >
                Inspect Details
                <ArrowRight className="w-3 h-3" />
              </button>

              {canWriteShipping && shipment.dispatchStatus === 'pending_pickup' && (
                <button
                  type="button"
                  onClick={() => onRequestManifest(shipment)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[8px] bg-[#101820] hover:bg-[#0A84FF] text-white text-[11px] font-semibold cursor-pointer"
                >
                  <Truck className="w-3 h-3" />
                  Create Manifest
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </SectionCard>
  );
}
