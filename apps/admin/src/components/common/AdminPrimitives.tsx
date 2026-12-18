import { ReactNode } from 'react';
import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  Minus,
  ShieldAlert,
} from 'lucide-react';
import { useAdminAuth } from '@/context/AdminAuthContext';
import type { AdminPermission } from '@/types/admin';

export type BadgeTone =
  | 'navy'
  | 'fuchsia'
  | 'ice'
  | 'neutral'
  | 'accent'
  | 'success'
  | 'warning'
  | 'error';

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-[#E2E8F0] mb-6">
      <div className="min-w-0">
        <div className="inline-flex items-center gap-2 mb-1.5">
          <span className="w-2 h-2 rounded-full bg-[#0A84FF]" />
          <span className="eyebrow-label text-[#64748B] font-semibold">{eyebrow}</span>
        </div>
        <h1 className="text-2xl sm:text-[28px] font-bold text-[#111827] tracking-tight leading-tight">
          {title}
        </h1>
        {description && (
          <p className="text-xs sm:text-sm text-[#64748B] mt-1.5 max-w-2xl leading-relaxed">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

export function StatusBadge({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: BadgeTone;
}) {
  const styles: Record<BadgeTone, string> = {
    accent: 'bg-[#0A84FF]/10 text-[#0A84FF] border-[#0A84FF]/25',
    success: 'bg-[#16A34A]/10 text-[#15803D] border-[#16A34A]/25',
    warning: 'bg-[#D97706]/10 text-[#B45309] border-[#D97706]/25',
    error: 'bg-[#DC2626]/10 text-[#B91C1C] border-[#DC2626]/25',
    neutral: 'bg-[#F8FAFC] text-[#475569] border-[#E2E8F0]',
    // Legacy tone aliases kept cleanly readable on light & dark surfaces
    navy: 'bg-[#101820] text-white border-[#101820]',
    fuchsia: 'bg-[#0A84FF]/10 text-[#0A84FF] border-[#0A84FF]/25',
    ice: 'bg-[#F1F5F9] text-[#111827] border-[#CBD5E1]',
  };

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 border font-mono text-[10px] font-semibold uppercase tracking-[0.08em] rounded-full whitespace-nowrap ${styles[tone]}`}
    >
      {label}
    </span>
  );
}

export function SectionCard({
  title,
  eyebrow,
  action,
  children,
  className = '',
}: {
  title?: string;
  eyebrow?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`min-w-0 bg-white border border-[#E2E8F0] rounded-[12px] p-5 sm:p-6 shadow-[0_1px_2px_rgba(16,24,32,0.04),0_8px_20px_-12px_rgba(16,24,32,0.08)] admin-enter ${className}`}
    >
      {(title || eyebrow || action) && (
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4 min-w-0">
          <div className="min-w-0">
            {eyebrow && (
              <span className="eyebrow-label text-[#64748B] font-semibold block mb-1">
                {eyebrow}
              </span>
            )}
            {title && <h2 className="text-base sm:text-lg font-bold text-[#111827]">{title}</h2>}
          </div>
          {action && <div className="min-w-0 max-w-full sm:shrink-0">{action}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function SkeletonBlock({ className = 'h-4 w-24 rounded-md' }: { className?: string }) {
  return <div aria-hidden="true" className={`admin-skeleton ${className}`} />;
}

export interface StatCardDelta {
  valueLabel: string;
  direction: 'up' | 'down' | 'neutral';
  contextLabel?: string;
}

export function StatCard({
  label,
  value,
  subtext,
  accent = false,
  tone = 'default',
  icon,
  delta,
  loading = false,
  errorMessage,
}: {
  label: string;
  value: string | number;
  subtext?: string;
  accent?: boolean;
  tone?: 'default' | 'accent' | 'success' | 'warning' | 'error';
  icon?: ReactNode;
  delta?: StatCardDelta | null;
  loading?: boolean;
  errorMessage?: string | null;
}) {
  const effectiveTone = tone !== 'default' ? tone : accent ? 'accent' : 'default';

  const iconBoxClasses: Record<typeof effectiveTone, string> = {
    default: 'bg-[#F1F5F9] text-[#111827]',
    accent: 'bg-[#0A84FF]/10 text-[#0A84FF]',
    success: 'bg-[#16A34A]/10 text-[#16A34A]',
    warning: 'bg-[#D97706]/10 text-[#D97706]',
    error: 'bg-[#DC2626]/10 text-[#DC2626]',
  };

  const valueClasses: Record<typeof effectiveTone, string> = {
    default: 'text-[#111827]',
    accent: 'text-[#0A84FF]',
    success: 'text-[#111827]',
    warning: 'text-[#B45309]',
    error: 'text-[#DC2626]',
  };

  const deltaClasses: Record<StatCardDelta['direction'], string> = {
    up: 'bg-[#16A34A]/10 text-[#15803D]',
    down: 'bg-[#DC2626]/10 text-[#B91C1C]',
    neutral: 'bg-[#F1F5F9] text-[#64748B]',
  };

  return (
    <div className="bg-white border border-[#E2E8F0] rounded-[12px] p-5 flex flex-col justify-between gap-3.5 shadow-[0_1px_2px_rgba(16,24,32,0.04),0_8px_20px_-12px_rgba(16,24,32,0.08)] admin-card-interactive admin-enter">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#64748B]">
          {label}
        </span>
        {icon && (
          <span
            className={`w-9 h-9 rounded-[10px] flex items-center justify-center shrink-0 ${iconBoxClasses[effectiveTone]}`}
          >
            {icon}
          </span>
        )}
      </div>

      {loading ? (
        <div className="space-y-2 py-1" role="status" aria-label={`Loading ${label}`}>
          <SkeletonBlock className="h-7 w-28 rounded-md" />
          <SkeletonBlock className="h-3.5 w-36 rounded-md" />
        </div>
      ) : errorMessage ? (
        <div className="space-y-1">
          <div className="text-sm font-semibold text-[#DC2626]">Unavailable</div>
          <p className="text-[11px] text-[#64748B] leading-snug">{errorMessage}</p>
        </div>
      ) : (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div
              className={`font-editorial text-2xl sm:text-[26px] font-bold tracking-tight tabular-nums leading-none ${valueClasses[effectiveTone]}`}
            >
              {value}
            </div>
            {delta && (
              <span
                className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full font-mono text-[10px] font-semibold tabular-nums ${deltaClasses[delta.direction]}`}
              >
                {delta.direction === 'up' && <ArrowUpRight className="w-3 h-3" />}
                {delta.direction === 'down' && <ArrowDownRight className="w-3 h-3" />}
                {delta.direction === 'neutral' && <Minus className="w-3 h-3" />}
                {delta.valueLabel}
              </span>
            )}
          </div>
          {subtext && <p className="text-xs text-[#64748B] leading-snug">{subtext}</p>}
        </div>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  message,
  action,
}: {
  title: string;
  message: string;
  action?: ReactNode;
}) {
  return (
    <div className="bg-[#F8FAFC] border border-dashed border-[#CBD5E1] rounded-[12px] p-8 text-center space-y-2">
      <AlertCircle className="w-6 h-6 text-[#0A84FF] mx-auto" />
      <h3 className="text-sm sm:text-base font-bold text-[#111827]">{title}</h3>
      <p className="text-xs text-[#64748B] max-w-md mx-auto leading-relaxed">{message}</p>
      {action && <div className="pt-2">{action}</div>}
    </div>
  );
}

export function PermissionRequired({
  permission,
  children,
}: {
  permission: AdminPermission;
  children: ReactNode;
}) {
  const { hasPermission, session } = useAdminAuth();
  if (hasPermission(permission)) return <>{children}</>;

  return (
    <div className="bg-white border border-[#DC2626]/30 rounded-[12px] p-8 text-center space-y-2.5 shadow-[0_1px_2px_rgba(16,24,32,0.04)]">
      <ShieldAlert className="w-7 h-7 text-[#DC2626] mx-auto" />
      <h2 className="text-lg font-bold text-[#111827]">Restricted Section</h2>
      <p className="text-xs text-[#64748B] max-w-md mx-auto leading-relaxed">
        Current role <strong className="font-mono text-[#111827]">{session.role}</strong> does not include permission{' '}
        <code className="px-1.5 py-0.5 bg-[#F1F5F9] text-[#111827] rounded font-mono text-[11px]">{permission}</code>. Switch role
        in the top bar (Dev RBAC Simulator) or contact an Owner account.
      </p>
    </div>
  );
}
