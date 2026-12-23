import { AlertTriangle, CheckCircle2, Circle, Clock } from 'lucide-react';
import type { ShipmentTimelineStep } from '@/components/shipping/shippingDisplayHelpers';

export function ShipmentTrackingTimeline({
  steps,
}: {
  steps: ShipmentTimelineStep[];
}) {
  return (
    <ol className="space-y-3" aria-label="Shipment factual tracking timeline">
      {steps.map((step) => {
        const icon =
          step.state === 'completed' ? (
            <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
          ) : step.state === 'active' ? (
            <Clock className="w-4 h-4 text-[#0A84FF] shrink-0 mt-0.5" />
          ) : step.state === 'exception' ? (
            <AlertTriangle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
          ) : (
            <Circle className="w-4 h-4 text-[#CBD5E1] shrink-0 mt-0.5" />
          );

        return (
          <li
            key={step.id}
            className={`p-3 rounded-[10px] border flex items-start gap-3 ${
              step.state === 'exception'
                ? 'border-[#FECACA] bg-[#FEF2F2]/60'
                : step.state === 'active'
                  ? 'border-[#BFDBFE] bg-[#EFF6FF]/60'
                  : 'border-[#E2E8F0] bg-[#F8FAFC]'
            }`}
          >
            {icon}
            <div className="min-w-0 space-y-0.5">
              <p className="text-xs font-semibold text-[#111827]">{step.label}</p>
              <p className="text-[11px] text-[#475569] leading-relaxed">
                {step.detail}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
