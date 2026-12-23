import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, MapPinOff, Package, Truck, X } from 'lucide-react';
import { StatusBadge } from '@/components/common/AdminPrimitives';
import {
  ConfirmationDialog,
  InlineFeedback,
  ModalPortal,
} from '@/components/common/CommercePrimitives';
import { maskCustomerPhone } from '@/components/customers/customerDisplayHelpers';
import { SHIPPING_STATUS_META } from '@/components/orders/orderDisplayHelpers';
import { DeliveryVerificationStatus } from '@/components/shipping/DeliveryVerificationStatus';
import { ShipmentTrackingTimeline } from '@/components/shipping/ShipmentTrackingTimeline';
import { buildFactualShipmentTimeline } from '@/components/shipping/shippingDisplayHelpers';
import type { AdminOrder, ShipmentRecord } from '@/types/admin';

export function ShipmentDetailDrawer({
  shipment,
  linkedOrder,
  canReadOrders,
  canReadReturns,
  canWriteShipping,
  canIssueOtp,
  onClose,
  onManifestShipment,
  onIssueDeliveryOtp,
}: {
  shipment: ShipmentRecord;
  linkedOrder?: AdminOrder;
  canReadOrders: boolean;
  canReadReturns: boolean;
  canWriteShipping: boolean;
  canIssueOtp: boolean;
  onClose: () => void;
  onManifestShipment: (orderId: string, preferredCourier?: string) => Promise<void>;
  onIssueDeliveryOtp: (orderId: string) => Promise<{ expiresAt: string; sent: boolean }>;
}) {
  const [confirmKind, setConfirmKind] = useState<'manifest' | 'otp' | null>(null);
  const [busyAction, setBusyAction] = useState<'manifest' | 'otp' | null>(null);
  const [lastIssuedOtpExpiresAt, setLastIssuedOtpExpiresAt] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    setFeedback(null);
    setConfirmKind(null);
    setLastIssuedOtpExpiresAt(null);
  }, [shipment.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busyAction && !confirmKind) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busyAction, confirmKind, onClose]);

  const dispatchMeta = SHIPPING_STATUS_META[shipment.dispatchStatus];
  const deliveryMeta = SHIPPING_STATUS_META[shipment.deliveryStatus];
  const steps = buildFactualShipmentTimeline(shipment, linkedOrder);

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Shipment details #${shipment.orderNumber}`}
        data-testid="shipment-detail-drawer"
        onClick={() => !busyAction && onClose()}
        className="fixed inset-0 z-50 bg-[#101820]/55 backdrop-blur-[2px] flex justify-end"
      >
        <aside
          onClick={(e) => e.stopPropagation()}
          className="bg-white w-full max-w-2xl h-full overflow-y-auto border-l border-[#E2E8F0] shadow-2xl flex flex-col"
        >
          {/* Sticky Header */}
          <div className="sticky top-0 z-10 bg-white/95 backdrop-blur-xs px-5 py-4 border-b border-[#E2E8F0] flex items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#0A84FF]">
                  Shipment &amp; Dispatch Dossier
                </span>
                <StatusBadge label={dispatchMeta.label} tone={dispatchMeta.tone} />
                <StatusBadge label={deliveryMeta.label} tone={deliveryMeta.tone} />
              </div>
              <h2 className="text-lg font-bold text-[#111827] font-mono">
                Order #{shipment.orderNumber}
              </h2>
              <p className="text-xs text-[#64748B]">
                {shipment.customerName} · {shipment.destinationCity}
              </p>
            </div>
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={onClose}
              aria-label="Close shipment drawer"
              className="p-2 rounded-[8px] border border-[#E2E8F0] text-[#64748B] hover:text-[#111827] hover:bg-[#F8FAFC] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 space-y-5 text-xs flex-1">
            {feedback && (
              <InlineFeedback
                tone={feedback.tone}
                message={feedback.message}
                onDismiss={() => setFeedback(null)}
              />
            )}

            {/* Carrier & Destination Summary */}
            <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3.5 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] space-y-1">
                <span className="font-mono text-[10px] uppercase text-[#64748B] block">
                  Carrier &amp; Tracking AWB
                </span>
                <p className="font-semibold text-[#111827]">{shipment.courierName}</p>
                <p className="font-mono text-[11px] text-[#0369A1]">
                  {shipment.trackingNumber ?? 'Awaiting AWB assignment'}
                </p>
                <p className="font-mono text-[10px] text-[#64748B]">
                  Updated {shipment.updatedAtIst}
                </p>
              </div>

              <div className="p-3.5 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] space-y-1">
                <span className="font-mono text-[10px] uppercase text-[#64748B] block">
                  Destination (Privacy Masked)
                </span>
                <p className="font-semibold text-[#111827]">{shipment.customerName}</p>
                <p className="text-[#475569]">{shipment.destinationCity}</p>
                {linkedOrder?.customerPhone && (
                  <p className="font-mono text-[10px] text-[#64748B]">
                    Contact: {maskCustomerPhone(linkedOrder.customerPhone)}
                  </p>
                )}
              </div>
            </section>

            {/* Operational Links & Actions */}
            <section className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-[10px] border border-[#E2E8F0] bg-white">
              <div className="flex flex-wrap items-center gap-3">
                {canReadOrders && (
                  <Link
                    to={`/orders?q=${encodeURIComponent(shipment.orderNumber)}`}
                    className="inline-flex items-center gap-1 font-semibold text-[#0A84FF] hover:underline"
                  >
                    <Package className="w-3.5 h-3.5" />
                    View Order #{shipment.orderNumber}
                    <ExternalLink className="w-3 h-3" />
                  </Link>
                )}
                {canReadReturns && (
                  <Link
                    to={`/returns?search=${encodeURIComponent(shipment.orderNumber)}`}
                    className="inline-flex items-center gap-1 font-semibold text-[#111827] hover:text-[#0A84FF]"
                  >
                    Related Returns
                    <ExternalLink className="w-3 h-3" />
                  </Link>
                )}
              </div>

              {canWriteShipping && shipment.dispatchStatus === 'pending_pickup' && (
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => setConfirmKind('manifest')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] bg-[#0A84FF] hover:bg-[#006FE0] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  <Truck className="w-3.5 h-3.5" />
                  Create Shiprocket Manifest
                </button>
              )}
            </section>

            {/* Delivery OTP Verification */}
            <DeliveryVerificationStatus
              shipment={shipment}
              linkedOrder={linkedOrder}
              lastIssuedExpiresAt={lastIssuedOtpExpiresAt}
              canIssueOtp={canIssueOtp}
              busyAction={busyAction === 'otp'}
              onRequestIssueOtp={() => setConfirmKind('otp')}
            />

            {/* Tracking Timeline */}
            <section className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#111827]">
                Factual Shipment Progression
              </h3>
              <ShipmentTrackingTimeline steps={steps} />
            </section>

            {/* Backend Sync Note */}
            <div className="p-3.5 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] space-y-1">
              <span className="font-mono text-[10px] font-bold uppercase text-[#64748B] block">
                Logistics Sync Note
              </span>
              <p className="text-[#475569]">{shipment.syncNote}</p>
            </div>

            {/* Honest Google Maps / Live Location Absence Disclosure */}
            <div
              data-testid="shipping-map-unavailable"
              className="p-3.5 rounded-[10px] border border-dashed border-[#CBD5E1] bg-[#F8FAFC] flex items-start gap-2.5 text-[#64748B]"
            >
              <MapPinOff className="w-4 h-4 text-[#94A3B8] shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-semibold text-[#111827]">
                  Live Route Map &amp; Driver GPS Telemetry Unavailable
                </p>
                <p className="text-[11px] leading-relaxed">
                  Backend <code>GET /api/v1/admin/shipments</code> does not return courier GPS coordinates or Google Maps credentials. Real-time courier pins are omitted rather than simulated.
                </p>
              </div>
            </div>
          </div>
        </aside>

        <ConfirmationDialog
          open={Boolean(confirmKind)}
          title={
            confirmKind === 'otp'
              ? `Issue Delivery OTP for #${shipment.orderNumber}?`
              : `Create Shiprocket Manifest for #${shipment.orderNumber}?`
          }
          description={
            confirmKind === 'otp'
              ? 'Dispatches a fresh backend-signed Delivery OTP challenge to the customer via SMS/notification. No OTP secret is returned to Admin.'
              : `Submits POST /api/v1/admin/shipping/manifest with courier preference "${shipment.courierName}".`
          }
          confirmLabel={
            confirmKind === 'otp' ? 'Issue Delivery OTP' : 'Confirm Manifest'
          }
          busy={Boolean(busyAction)}
          onCancel={() => !busyAction && setConfirmKind(null)}
          onConfirm={async () => {
            if (!confirmKind) return;
            setFeedback(null);
            setBusyAction(confirmKind);
            try {
              if (confirmKind === 'manifest') {
                await onManifestShipment(shipment.orderId, shipment.courierName);
                setFeedback({
                  tone: 'success',
                  message: `Shiprocket manifest updated for #${shipment.orderNumber}.`,
                });
              } else {
                const res = await onIssueDeliveryOtp(shipment.orderId);
                setLastIssuedOtpExpiresAt(res.expiresAt);
                setFeedback({
                  tone: 'success',
                  message: `Delivery OTP ${res.sent ? 'dispatched' : 'generated'} (expires ${res.expiresAt}).`,
                });
              }
              setConfirmKind(null);
            } catch (err) {
              setFeedback({
                tone: 'error',
                message:
                  err instanceof Error ? err.message : 'Shipping action failed on server.',
              });
              setConfirmKind(null);
            } finally {
              setBusyAction(null);
            }
          }}
        />
      </div>
    </ModalPortal>
  );
}
