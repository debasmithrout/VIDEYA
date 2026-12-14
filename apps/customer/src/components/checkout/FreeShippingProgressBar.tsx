import { Truck } from 'lucide-react';
import { formatInr } from '@/services/catalogService';

interface FreeShippingProgressBarProps {
  subtotalInr: number;
  /** Authoritative threshold supplied by backend config; null/undefined means no blanket guarantee */
  thresholdInr?: number | null;
  className?: string;
}

export function FreeShippingProgressBar({
  subtotalInr,
  thresholdInr = null,
  className = '',
}: FreeShippingProgressBarProps) {
  if (typeof thresholdInr !== 'number' || thresholdInr <= 0) {
    return (
      <div
        data-testid="shipping-policy-notice"
        className={`p-3 bg-[var(--color-ice-blue)]/45 border border-[var(--border-subtle)] rounded-arch text-[11px] text-[var(--color-deep-blue)] flex items-start gap-2 ${className}`}
      >
        <Truck className="w-4 h-4 text-[var(--color-fuchsia)] shrink-0 mt-0.5" />
        <span>
          Shipping charges &amp; courier dispatch timeline are verified from your delivery PIN code at checkout.
        </span>
      </div>
    );
  }

  const remaining = Math.max(0, thresholdInr - subtotalInr);
  const pct = Math.min(100, Math.max(0, Math.round((subtotalInr / thresholdInr) * 100)));
  const unlocked = remaining === 0 && subtotalInr > 0;

  return (
    <div
      data-testid="free-shipping-progress"
      className={`p-3 bg-[var(--color-ice-blue)]/45 border border-[var(--border-subtle)] rounded-arch space-y-2 ${className}`}
    >
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-[var(--color-deep-blue)]">
          <Truck className="w-3.5 h-3.5 text-[var(--color-fuchsia)] shrink-0" />
          {unlocked
            ? 'Qualifying order subtotal reached for free standard shipping'
            : `Add ${formatInr(remaining)} more for configured free shipping (${formatInr(thresholdInr)}+)`}
        </span>
        <span className="font-mono text-[10px] font-bold text-[var(--color-fuchsia)]">
          {pct}%
        </span>
      </div>
      <div className="h-1.5 w-full bg-white rounded-full overflow-hidden border border-[var(--border-subtle)]">
        <div
          className="h-full bg-[var(--color-fuchsia)] transition-all duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
