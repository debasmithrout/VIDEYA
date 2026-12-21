import { KeyRound, Loader2, Lock, ShieldCheck } from 'lucide-react';
import { StatusBadge } from '@/components/common/AdminPrimitives';
import type { AdminOrder, ShipmentRecord } from '@/types/admin';

export function DeliveryVerificationStatus({
  shipment,
  linkedOrder,
  lastIssuedExpiresAt,
  canIssueOtp,
  busyAction,
  onRequestIssueOtp,
}: {
  shipment: ShipmentRecord;
  linkedOrder?: AdminOrder;
  lastIssuedExpiresAt?: string | null;
  canIssueOtp: boolean;
  busyAction: boolean;
  onRequestIssueOtp: () => void;
}) {
  const isDelivered = shipment.deliveryStatus === 'delivered' || linkedOrder?.orderStatus === 'delivered';
  const isEligibleForOtp =
    shipment.deliveryStatus === 'in_transit' ||
    shipment.deliveryStatus === 'out_for_delivery' ||
    linkedOrder?.orderStatus === 'shipped' ||
    linkedOrder?.orderStatus === 'out_for_delivery';

  return (
    <section
      data-testid="delivery-otp-panel"
      className="p-4 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#111827]">
          <ShieldCheck className="w-4 h-4 text-[#0A84FF]" />
          Delivery OTP Verification Posture
        </span>
        {isDelivered ? (
          <StatusBadge label="DELIVERED" tone="success" />
        ) : lastIssuedExpiresAt ? (
          <StatusBadge label="OTP ISSUED (PROTECTED)" tone="accent" />
        ) : (
          <StatusBadge label="BACKEND AUTHORITATIVE" tone="neutral" />
        )}
      </div>

      <p className="text-[11px] text-[#475569] leading-relaxed">
        {isDelivered
          ? `Parcel handover is completed (${shipment.updatedAtIst}). Raw OTP codes are never stored or readable in Admin.`
          : lastIssuedExpiresAt
            ? `A fresh Delivery OTP challenge was dispatched (expires ${lastIssuedExpiresAt}). Raw OTP codes remain hidden.`
            : 'Delivery OTP verification is executed authoritatively by the backend API before final handover. Raw OTP codes remain hidden.'}
      </p>

      {isEligibleForOtp && !isDelivered && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E2E8F0]">
          {canIssueOtp ? (
            <button
              type="button"
              disabled={busyAction}
              onClick={onRequestIssueOtp}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] border border-[#0A84FF]/40 bg-white text-[#0369A1] hover:bg-[#0A84FF] hover:text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
            >
              {busyAction ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <KeyRound className="w-3.5 h-3.5" />
              )}
              Issue Delivery OTP
            </button>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-[11px] text-[#64748B]">
              <Lock className="w-3.5 h-3.5" />
              Requires <code>orders:write</code> permission to issue a Delivery OTP challenge.
            </span>
          )}
        </div>
      )}
    </section>
  );
}
