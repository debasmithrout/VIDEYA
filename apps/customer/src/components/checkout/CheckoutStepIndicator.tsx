import { Check } from 'lucide-react';
import type { CheckoutStepNumber } from '@/types/checkout';

interface CheckoutStepIndicatorProps {
  currentStep: CheckoutStepNumber;
  highestReachableStep: CheckoutStepNumber;
  onSelectStep: (step: CheckoutStepNumber) => void;
  lockedForResult?: boolean;
}

const STEPS: Array<{ num: CheckoutStepNumber; shortLabel: string }> = [
  { num: 1, shortLabel: 'Cart' },
  { num: 2, shortLabel: 'Address' },
  { num: 3, shortLabel: 'Delivery' },
  { num: 4, shortLabel: 'GST Bill' },
  { num: 5, shortLabel: 'Payment' },
  { num: 6, shortLabel: 'Review' },
];

export function CheckoutStepIndicator({
  currentStep,
  highestReachableStep,
  onSelectStep,
  lockedForResult = false,
}: CheckoutStepIndicatorProps) {
  return (
    <nav
      aria-label="Checkout progress"
      className="bg-white border border-[var(--border-subtle)] rounded-arch p-3 sm:p-4"
    >
      <ol className="grid grid-cols-3 sm:grid-cols-6 gap-2">
        {STEPS.map((step) => {
          const isCurrent = currentStep === step.num && !lockedForResult;
          const isCompleted = currentStep > step.num || lockedForResult;
          const canJump = !lockedForResult && step.num <= highestReachableStep;

          return (
            <li key={step.num}>
              <button
                type="button"
                disabled={!canJump}
                onClick={() => {
                  if (canJump) onSelectStep(step.num);
                }}
                aria-current={isCurrent ? 'step' : undefined}
                className={`w-full px-2.5 py-2 border rounded-sharp flex items-center gap-2 text-left transition-colors ${
                  isCurrent
                    ? 'bg-[var(--color-fuchsia)] border-[var(--color-fuchsia)] text-white cursor-pointer'
                    : isCompleted
                    ? 'bg-[var(--color-deep-blue)] border-[var(--color-deep-blue)] text-white cursor-pointer hover:bg-[var(--color-fuchsia)] hover:border-[var(--color-fuchsia)]'
                    : canJump
                    ? 'bg-[var(--color-ice-blue)]/45 border-[var(--border-strong)] text-[var(--color-deep-blue)] cursor-pointer hover:border-[var(--color-fuchsia)]'
                    : 'bg-[var(--color-ice-blue)]/20 border-[var(--border-subtle)] text-[var(--ink-muted)] cursor-not-allowed'
                }`}
              >
                <span className="w-5 h-5 shrink-0 inline-flex items-center justify-center font-mono text-[10px] font-bold border border-current rounded-sharp">
                  {isCompleted ? <Check className="w-3 h-3" /> : step.num}
                </span>
                <span className="font-mono text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.08em] truncate">
                  {step.shortLabel}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
