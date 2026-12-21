import { ShieldCheck, UserCheck, UserX, Users, KeyRound } from 'lucide-react';
import { StatCard } from '@/components/common/AdminPrimitives';
import type { StaffOverviewMetrics } from '@/components/staff/staffDisplayHelpers';

export function StaffKpiCards({
  metrics,
  loading,
  errorMessage,
  scopeLabel,
}: {
  metrics: StaffOverviewMetrics;
  loading: boolean;
  errorMessage?: string | null;
  scopeLabel: string;
}) {
  return (
    <section aria-label="Staff & Access Overview KPIs">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <StatCard
          label="Total Staff Roster"
          tone="accent"
          loading={loading}
          errorMessage={errorMessage}
          value={metrics.totalStaff}
          subtext={scopeLabel}
          icon={<Users className="w-4 h-4" />}
        />

        <StatCard
          label="Active Accounts"
          tone="success"
          loading={loading}
          errorMessage={errorMessage}
          value={metrics.activeStaff}
          subtext={`${metrics.activeOwnerCount} active OWNER account`}
          icon={<UserCheck className="w-4 h-4" />}
        />

        <StatCard
          label="Suspended / Inactive"
          tone={metrics.inactiveStaff > 0 ? 'warning' : 'default'}
          loading={loading}
          errorMessage={errorMessage}
          value={metrics.inactiveStaff}
          subtext="Revoked or pending onboarding"
          icon={<UserX className="w-4 h-4" />}
        />

        <StatCard
          label="Active Roles Used"
          tone="default"
          loading={loading}
          errorMessage={errorMessage}
          value={metrics.activeRolesCount}
          subtext="Out of 5 fixed backend RBAC roles"
          icon={<ShieldCheck className="w-4 h-4" />}
        />

        <StatCard
          label="MFA Enrolled"
          tone="default"
          loading={loading}
          errorMessage={errorMessage}
          value={metrics.mfaEnabledCount}
          subtext="Per-staff MFA readiness counter"
          icon={<KeyRound className="w-4 h-4" />}
        />
      </div>
    </section>
  );
}
