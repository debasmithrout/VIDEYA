import { Activity, AlertTriangle, Package, ShieldCheck, Users } from 'lucide-react';
import { StatCard } from '@/components/common/AdminPrimitives';
import type { ActivityOverviewMetrics } from '@/components/activity/activityDisplayHelpers';

export function ActivityKpiCards({
  metrics,
  loading,
  errorMessage,
  scopeLabel,
}: {
  metrics: ActivityOverviewMetrics;
  loading: boolean;
  errorMessage?: string | null;
  scopeLabel: string;
}) {
  return (
    <section aria-label="Activity Log Overview KPIs">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <StatCard
          label="Recorded Events"
          tone="accent"
          loading={loading}
          errorMessage={errorMessage}
          value={metrics.totalEvents}
          subtext={scopeLabel}
          icon={<Activity className="w-4 h-4" />}
        />

        <StatCard
          label="Staff & Auth Events"
          tone="default"
          loading={loading}
          errorMessage={errorMessage}
          value={metrics.staffAuthEvents}
          subtext="Logins, status & staff provisioning"
          icon={<ShieldCheck className="w-4 h-4" />}
        />

        <StatCard
          label="Commerce Operations"
          tone="success"
          loading={loading}
          errorMessage={errorMessage}
          value={metrics.commerceEvents}
          subtext={`${metrics.configEvents} config/content changes`}
          icon={<Package className="w-4 h-4" />}
        />

        <StatCard
          label="Recorded Failures"
          tone={metrics.failedEvents > 0 ? 'warning' : 'default'}
          loading={loading}
          errorMessage={errorMessage}
          value={metrics.failedEvents}
          subtext="Failed logins / rejected operations"
          icon={<AlertTriangle className="w-4 h-4" />}
        />

        <StatCard
          label="Distinct Actors"
          tone="default"
          loading={loading}
          errorMessage={errorMessage}
          value={metrics.distinctActorsCount}
          subtext="Unique staff/system IDs in scope"
          icon={<Users className="w-4 h-4" />}
        />
      </div>
    </section>
  );
}
