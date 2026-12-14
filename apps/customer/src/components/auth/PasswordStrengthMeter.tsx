import { Check, Circle } from 'lucide-react';
import { evaluatePasswordStrength } from '@/services/authService';
import type { PasswordStrengthLevel } from '@/types/auth';

interface PasswordStrengthMeterProps {
  password: string;
}

const LEVEL_BADGE_CLASSES: Record<PasswordStrengthLevel, string> = {
  Weak: 'bg-[var(--color-fuchsia)]/12 text-[var(--color-fuchsia)] border-[var(--color-fuchsia)]/40',
  Fair: 'bg-[var(--color-ice-blue)] text-[var(--color-deep-blue)] border-[var(--border-strong)]',
  Good: 'bg-[var(--color-deep-blue)]/12 text-[var(--color-deep-blue)] border-[var(--color-deep-blue)]',
  Strong: 'bg-[var(--color-deep-blue)] text-white border-[var(--color-deep-blue)]',
};

const LEVEL_BAR_COLORS: Record<PasswordStrengthLevel, string> = {
  Weak: 'bg-[var(--color-fuchsia)]',
  Fair: 'bg-[var(--color-deep-blue)]/55',
  Good: 'bg-[var(--color-deep-blue)]/85',
  Strong: 'bg-[var(--color-deep-blue)]',
};

export function PasswordStrengthMeter({ password }: PasswordStrengthMeterProps) {
  const strength = evaluatePasswordStrength(password);
  const activeSegments = password.length === 0 ? 0 : strength.score;

  return (
    <div
      className="p-3.5 bg-[var(--color-ice-blue)]/40 border border-[var(--border-subtle)] rounded-arch space-y-3"
      aria-live="polite"
      data-testid="password-strength-meter"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--color-deep-blue)]">
          Password Strength
        </span>
        <span
          className={`px-2 py-0.5 border font-mono text-[10px] font-bold uppercase tracking-[0.14em] rounded-sharp transition-colors ${
            password.length === 0
              ? 'bg-white text-[var(--ink-muted)] border-[var(--border-subtle)]'
              : LEVEL_BADGE_CLASSES[strength.level]
          }`}
          data-testid="password-strength-label"
        >
          {password.length === 0 ? 'Not Entered' : strength.level}
        </span>
      </div>

      {/* 4-bar visual strength meter */}
      <div className="grid grid-cols-4 gap-1.5" role="progressbar" aria-valuenow={activeSegments} aria-valuemin={0} aria-valuemax={4}>
        {[1, 2, 3, 4].map((segment) => {
          const filled = activeSegments >= segment;
          return (
            <div
              key={segment}
              className={`h-1.5 rounded-sharp transition-all duration-200 ${
                filled ? LEVEL_BAR_COLORS[strength.level] : 'bg-[var(--border-subtle)]'
              }`}
            />
          );
        })}
      </div>

      {/* Individual requirement checklist */}
      <ul className="space-y-1.5">
        {strength.requirements.map((req) => (
          <li
            key={req.id}
            data-requirement-met={req.met ? 'true' : 'false'}
            className={`flex items-center gap-2 text-xs transition-colors ${
              req.met ? 'text-[var(--color-deep-blue)] font-medium' : 'text-[var(--ink-muted)]'
            }`}
          >
            {req.met ? (
              <span className="w-4 h-4 bg-[var(--color-deep-blue)] text-white inline-flex items-center justify-center rounded-sharp shrink-0">
                <Check className="w-3 h-3" />
              </span>
            ) : (
              <span className="w-4 h-4 border border-[var(--border-strong)] bg-white text-[var(--ink-muted)] inline-flex items-center justify-center rounded-sharp shrink-0">
                <Circle className="w-2 h-2" />
              </span>
            )}
            <span>{req.label}</span>
          </li>
        ))}
      </ul>

      <p className="text-[11px] text-[var(--ink-muted)] leading-snug">
        Live check guides password quality on-screen. The backend auth service enforces server-side policy and secure hashing before account creation.
      </p>
    </div>
  );
}
