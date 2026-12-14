import { useEffect, useState } from 'react';
import { AlertCircle, Check, Clock, KeyRound, MapPin, RefreshCcw, ShieldCheck, Truck } from 'lucide-react';
import {
  type CustomerDeliveryOtpStatusDto,
  canRenderResendDeliveryOtp,
} from '@/services/deliveryOtpService';
import type { DeliveryOtpStatus, OrderTrackingStage } from '@/types/account';

interface OrderTrackingTimelineProps {
  stages: OrderTrackingStage[];
  orderStatus?: string;
  deliveryOtpStatus: DeliveryOtpStatus | string;
  deliveryOtpVerifiedAt?: string | null;
  courierName?: string | null;
  trackingNumber?: string | null;
  deliveryOtpDetail?: CustomerDeliveryOtpStatusDto | null;
  otpLoading?: boolean;
  otpError?: string | null;
  resendingOtp?: boolean;
  otpActionNotice?: { type: 'success' | 'error'; message: string } | null;
  otpCooldownRetryAfterSeconds?: number | null;
  onResendOtp?: () => void;
  onRefreshOtp?: () => void;
}

const OTP_STATUS_META: Record<
  DeliveryOtpStatus,
  { label: string; badgeClass: string; helper: string }
> = {
  verification_pending: {
    label: 'Verification Pending',
    badgeClass: 'bg-[var(--color-fuchsia)]/12 text-[var(--color-fuchsia)] border-[var(--color-fuchsia)]/40',
    helper:
      'Share the backend-issued delivery PIN only directly with the courier upon physical inspection of the sealed parcel.',
  },
  otp_verified: {
    label: 'OTP Verified',
    badgeClass: 'bg-[var(--color-deep-blue)]/10 text-[var(--color-deep-blue)] border-[var(--color-deep-blue)]',
    helper: 'Delivery verification OTP matched on the server. Completion handoff recording in progress.',
  },
  delivery_completed: {
    label: 'Delivery Completed',
    badgeClass: 'bg-[var(--color-deep-blue)] text-white border-[var(--color-deep-blue)]',
    helper: 'Courier handoff verified by backend Delivery OTP confirmation.',
  },
  unavailable: {
    label: 'OTP Unavailable',
    badgeClass: 'bg-[var(--color-ice-blue)] text-[var(--color-deep-blue)] border-[var(--border-strong)]',
    helper: 'Order has not entered active doorstep courier verification yet.',
  },
};

function formatTimelineDate(iso: string | null): string {
  if (!iso) return 'Pending event';
  try {
    return (
      new Intl.DateTimeFormat('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Asia/Kolkata',
      }).format(new Date(iso)) + ' IST'
    );
  } catch {
    return iso;
  }
}

export function OrderTrackingTimeline({
  stages,
  orderStatus,
  deliveryOtpStatus,
  deliveryOtpVerifiedAt,
  courierName,
  trackingNumber,
  deliveryOtpDetail = null,
  otpLoading = false,
  otpError = null,
  resendingOtp = false,
  otpActionNotice = null,
  otpCooldownRetryAfterSeconds = null,
  onResendOtp,
  onRefreshOtp,
}: OrderTrackingTimelineProps) {
  const effectiveStatus = (deliveryOtpDetail?.deliveryOtpStatus ?? deliveryOtpStatus) as DeliveryOtpStatus;
  const effectiveVerifiedAt = deliveryOtpDetail?.deliveryOtpVerifiedAt ?? deliveryOtpVerifiedAt;
  const effectiveOrderStatus = deliveryOtpDetail?.orderStatus ?? orderStatus ?? '';

  const otpMeta = OTP_STATUS_META[effectiveStatus] ?? OTP_STATUS_META.unavailable;

  // Derived cooldown seconds strictly anchored to backend resendAvailableAt or 429 retryAfterSeconds
  const [remainingCooldownSec, setRemainingCooldownSec] = useState<number>(0);

  useEffect(() => {
    const computeSeconds = (): number => {
      if (typeof otpCooldownRetryAfterSeconds === 'number' && otpCooldownRetryAfterSeconds > 0) {
        return Math.ceil(otpCooldownRetryAfterSeconds);
      }
      if (deliveryOtpDetail?.resendAvailableAt) {
        const ms = Date.parse(deliveryOtpDetail.resendAvailableAt) - Date.now();
        return ms > 0 ? Math.ceil(ms / 1000) : 0;
      }
      return 0;
    };

    const initial = computeSeconds();
    setRemainingCooldownSec(initial);
    if (initial <= 0) return;

    const timer = window.setInterval(() => {
      setRemainingCooldownSec((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [deliveryOtpDetail?.resendAvailableAt, otpCooldownRetryAfterSeconds]);

  const showResendButton = Boolean(
    onResendOtp &&
      deliveryOtpDetail &&
      canRenderResendDeliveryOtp(deliveryOtpDetail)
  );

  const inCooldownWindow = Boolean(
    effectiveStatus === 'verification_pending' &&
      (effectiveOrderStatus === 'shipped' || effectiveOrderStatus === 'out_for_delivery') &&
      deliveryOtpDetail &&
      !deliveryOtpDetail.canResend &&
      (remainingCooldownSec > 0 || Boolean(deliveryOtpDetail.resendAvailableAt))
  );

  return (
    <section
      aria-label="Order tracking timeline"
      className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
        <div>
          <span className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">
            7-STAGE FULFILLMENT TIMELINE
          </span>
          <h2 className="font-editorial text-xl font-bold text-[var(--color-deep-blue)] uppercase mt-1">
            Order Tracking &amp; Dispatch Events
          </h2>
        </div>
        {(courierName || trackingNumber) && (
          <div className="text-right font-mono text-[11px] text-[var(--color-deep-blue)]">
            {courierName && <p className="font-semibold">{courierName}</p>}
            {trackingNumber && (
              <p className="text-[var(--ink-muted)]">AWB: {trackingNumber}</p>
            )}
          </div>
        )}
      </div>

      {/* 7-Stage Vertical Responsive Stepper */}
      <ol className="relative space-y-4">
        {stages.map((stage, idx) => {
          const isCompleted = stage.status === 'completed';
          const isCurrent = stage.status === 'current';
          const isLast = idx === stages.length - 1;

          return (
            <li
              key={stage.key}
              data-stage-key={stage.key}
              data-stage-status={stage.status}
              className="relative pl-10"
            >
              {!isLast && (
                <span
                  aria-hidden="true"
                  className={`absolute left-[13px] top-7 -bottom-4 w-[2px] ${
                    isCompleted ? 'bg-[var(--color-deep-blue)]' : 'bg-[var(--border-subtle)]'
                  }`}
                />
              )}

              <span
                aria-hidden="true"
                className={`absolute left-0 top-0.5 w-7 h-7 rounded-sharp border flex items-center justify-center ${
                  isCompleted
                    ? 'bg-[var(--color-deep-blue)] border-[var(--color-deep-blue)] text-white'
                    : isCurrent
                    ? 'bg-[var(--color-fuchsia)] border-[var(--color-fuchsia)] text-white'
                    : 'bg-white border-[var(--border-strong)] text-[var(--ink-muted)]'
                }`}
              >
                {isCompleted ? (
                  <Check className="w-3.5 h-3.5" />
                ) : isCurrent ? (
                  <Truck className="w-3.5 h-3.5" />
                ) : (
                  <Clock className="w-3.5 h-3.5" />
                )}
              </span>

              <div
                className={`p-3.5 rounded-arch border ${
                  isCurrent
                    ? 'bg-[var(--color-ice-blue)]/45 border-[var(--color-fuchsia)]'
                    : isCompleted
                    ? 'bg-white border-[var(--border-subtle)]'
                    : 'bg-[var(--color-ice-blue)]/18 border-[var(--border-subtle)] opacity-80'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] font-bold text-[var(--ink-muted)]">
                      0{idx + 1}
                    </span>
                    <h3 className="font-editorial text-sm font-bold text-[var(--color-deep-blue)] uppercase">
                      {stage.label}
                    </h3>
                    {isCurrent && (
                      <span className="px-2 py-0.5 bg-[var(--color-fuchsia)] text-white font-mono text-[9px] font-bold uppercase tracking-[0.12em] rounded-sharp">
                        ACTIVE STAGE
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                    {formatTimelineDate(stage.timestamp)}
                  </span>
                </div>

                <p className="text-xs text-[var(--ink-secondary)] mt-1 leading-relaxed">
                  {stage.description}
                </p>

                {stage.locationOrHub && (
                  <p className="inline-flex items-center gap-1 mt-1.5 font-mono text-[10px] uppercase text-[var(--color-deep-blue)]">
                    <MapPin className="w-3 h-3 text-[var(--color-fuchsia)]" />
                    {stage.locationOrHub}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      {/* Delivery Verification PIN / OTP Block (Customer Read & Resend Only — NEVER self-verify) */}
      <div
        data-testid="delivery-otp-panel"
        className="p-4 bg-[var(--color-ice-blue)]/40 border border-[var(--border-strong)] rounded-arch space-y-2.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[var(--color-deep-blue)]" />
            <span className="font-mono text-xs font-bold uppercase tracking-[0.12em] text-[var(--color-deep-blue)]">
              Delivery Verification PIN / OTP
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`px-2.5 py-0.5 border font-mono text-[10px] font-bold uppercase tracking-[0.12em] rounded-sharp ${otpMeta.badgeClass}`}
            >
              {otpMeta.label}
            </span>
            {onRefreshOtp && (
              <button
                type="button"
                onClick={onRefreshOtp}
                disabled={otpLoading}
                aria-label="Refresh Delivery OTP status"
                className="p-1 text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] cursor-pointer disabled:opacity-40"
              >
                <RefreshCcw className={`w-3.5 h-3.5 ${otpLoading ? 'animate-spin' : ''}`} />
              </button>
            )}
          </div>
        </div>

        <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
          {deliveryOtpDetail?.instructions ?? otpMeta.helper}
        </p>

        {deliveryOtpDetail && (
          <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[10px] text-[var(--color-deep-blue)]">
            {deliveryOtpDetail.activeChallengeStatus && (
              <span>
                Challenge:{' '}
                <strong className="uppercase">
                  {deliveryOtpDetail.activeChallengeStatus.replace(/_/g, ' ')}
                </strong>
              </span>
            )}
            {deliveryOtpDetail.expiresAt && (
              <span>Expires: {formatTimelineDate(deliveryOtpDetail.expiresAt)}</span>
            )}
          </div>
        )}

        {deliveryOtpDetail?.activeChallengeStatus === 'verification_failed' && (
          <p className="text-xs font-medium text-[var(--color-fuchsia)]">
            Maximum OTP verification attempts exceeded. Request a fresh Delivery OTP if eligible or contact VIDEYA Support.
          </p>
        )}

        {deliveryOtpDetail?.activeChallengeStatus === 'expired' && (
          <p className="text-xs font-medium text-[var(--color-fuchsia)]">
            Current Delivery OTP has expired. Use Resend Delivery OTP while shipment is out for delivery.
          </p>
        )}

        {effectiveVerifiedAt && (
          <p className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[var(--color-deep-blue)] font-semibold">
            <ShieldCheck className="w-3.5 h-3.5 text-[var(--color-fuchsia)]" />
            Verified at {formatTimelineDate(effectiveVerifiedAt)}
          </p>
        )}

        {otpError && (
          <div className="flex items-start gap-2 text-xs text-[var(--color-fuchsia)]">
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{otpError}</span>
          </div>
        )}

        {otpActionNotice && (
          <div
            role={otpActionNotice.type === 'error' ? 'alert' : 'status'}
            className={`text-xs font-medium ${
              otpActionNotice.type === 'error'
                ? 'text-[var(--color-fuchsia)]'
                : 'text-[var(--color-deep-blue)]'
            }`}
          >
            {otpActionNotice.message}
          </div>
        )}

        {(showResendButton || inCooldownWindow) && (
          <div className="pt-1 flex flex-wrap items-center gap-3">
            {showResendButton && (
              <button
                type="button"
                disabled={resendingOtp || remainingCooldownSec > 0}
                onClick={onResendOtp}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-white font-mono text-[10px] font-semibold uppercase tracking-[0.12em] rounded-sharp cursor-pointer disabled:opacity-50 transition-colors"
              >
                <RefreshCcw className="w-3 h-3" />
                {resendingOtp
                  ? 'Sending Delivery OTP...'
                  : remainingCooldownSec > 0
                    ? `Resend Available in ${remainingCooldownSec}s`
                    : 'Resend Delivery OTP'}
              </button>
            )}

            {inCooldownWindow && !showResendButton && (
              <span className="font-mono text-[10px] uppercase text-[var(--ink-muted)]">
                Resend cooldown active
                {remainingCooldownSec > 0
                  ? ` (${remainingCooldownSec}s remaining)`
                  : deliveryOtpDetail?.resendAvailableAt
                    ? ` until ${formatTimelineDate(deliveryOtpDetail.resendAvailableAt)}`
                    : ''}
              </span>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
