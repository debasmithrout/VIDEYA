import { ReactNode } from 'react';
import { AlertCircle, ShieldAlert } from 'lucide-react';
import { useAdminAuth } from '@/context/AdminAuthContext';
import type { AdminPermission } from '@/types/admin';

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
    <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-[var(--border-subtle)] mb-6">
      <div className="min-w-0">
        <div className="inline-flex items-center gap-2 mb-1">
          <span className="w-1.5 h-1.5 bg-[var(--color-fuchsia)]" />
          <span className="eyebrow-label text-[var(--color-deep-blue)] font-semibold">{eyebrow}</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[var(--color-deep-blue)] uppercase tracking-tight">
          {title}
        </h1>
        {description && (
          <p className="text-xs sm:text-sm text-[var(--ink-secondary)] mt-1 max-w-2xl leading-relaxed">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5 shrink-0">{actions}</div>}
    </div>
  );
}

export function StatusBadge({
  label,
  tone = 'navy',
}: {
  label: string;
  tone?: 'navy' | 'fuchsia' | 'ice' | 'neutral';
}) {
  const styles =
    tone === 'fuchsia'
      ? 'bg-[#DB0D75] text-white border-[#DB0D75]'
      : tone === 'ice'
        ? 'bg-[#D8E2EB] text-[#134371] border-[#134371]/25'
        : tone === 'neutral'
          ? 'bg-white text-[#134371] border-[#134371]/25'
          : 'bg-[#134371] text-white border-[#134371]';

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 border font-mono text-[10px] font-semibold uppercase tracking-[0.12em] rounded-sharp whitespace-nowrap ${styles}`}
    >
      {label}
    </span>
  );
}

export function StatCard({
  label,
  value,
  subtext,
  accent = false,
  icon,
}: {
  label: string;
  value: string | number;
  subtext?: string;
  accent?: boolean;
  icon?: ReactNode;
}) {
  return (
    <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-4 flex flex-col justify-between gap-2.5 card-elevation">
      <div className="flex items-center justify-between gap-2">
        <span className="eyebrow-label text-[var(--ink-muted)] font-semibold">{label}</span>
        {icon && <span className={accent ? 'text-[#DB0D75]' : 'text-[#134371]'}>{icon}</span>}
      </div>
      <div>
        <div
          className={`font-editorial text-2xl font-bold tracking-tight ${
            accent ? 'text-[#DB0D75]' : 'text-[#134371]'
          }`}
        >
          {value}
        </div>
        {subtext && <p className="text-[11px] text-[var(--ink-muted)] mt-1">{subtext}</p>}
      </div>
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
    <div className="bg-white border border-dashed border-[var(--border-strong)] rounded-arch p-10 text-center space-y-2">
      <AlertCircle className="w-6 h-6 text-[#DB0D75] mx-auto" />
      <h3 className="text-base font-bold text-[#134371] uppercase">{title}</h3>
      <p className="text-xs text-[var(--ink-secondary)] max-w-md mx-auto">{message}</p>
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
    <div className="bg-white border border-[#DB0D75]/40 rounded-arch p-8 text-center space-y-2.5">
      <ShieldAlert className="w-7 h-7 text-[#DB0D75] mx-auto" />
      <h2 className="text-lg font-bold text-[#134371] uppercase">Restricted Section</h2>
      <p className="text-xs text-[var(--ink-secondary)] max-w-md mx-auto leading-relaxed">
        Current role <strong className="font-mono">{session.role}</strong> does not include permission{' '}
        <code className="px-1.5 py-0.5 bg-[#D8E2EB] font-mono text-[11px]">{permission}</code>. Switch role
        in the top bar (Dev RBAC Simulator) or contact an Owner account.
      </p>
    </div>
  );
}
