import { Award, Repeat, ShieldAlert, TrendingUp, UserCheck, UserPlus, Users } from 'lucide-react';
import { StatCard } from '@/components/common/AdminPrimitives';
import type { CustomerOverviewKpis } from '@/components/customers/customerDisplayHelpers';
import { formatInr } from '@/utils/format';

export function CustomerKpiCards({
  kpis,
  loading,
  errorMessage,
  canViewSpend,
  scopeLabel,
}: {
  kpis: CustomerOverviewKpis;
  loading: boolean;
  errorMessage?: string | null;
  canViewSpend: boolean;
  scopeLabel: string;
}) {
  return (
    <section aria-label="Customer Intelligence KPIs" className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <StatCard
          label="Total Customers"
          tone="accent"
          loading={loading}
          errorMessage={errorMessage}
          value={kpis.totalCustomers}
          subtext={`Deduplicated · ${scopeLabel}`}
          icon={<Users className="w-4 h-4" />}
        />

        <StatCard
          label="New Customers"
          tone="default"
          loading={loading}
          errorMessage={errorMessage}
          value={kpis.newCustomers}
          subtext={`1 recorded order · ${kpis.zeroOrderCustomers} zero-order`}
          icon={<UserPlus className="w-4 h-4" />}
        />

        <StatCard
          label="Returning"
          tone="success"
          loading={loading}
          errorMessage={errorMessage}
          value={kpis.returningCustomers}
          subtext="2+ recorded orders"
          icon={<UserCheck className="w-4 h-4" />}
        />

        <StatCard
          label="Active Profiles"
          tone="default"
          loading={loading}
          errorMessage={errorMessage}
          value={kpis.activeCustomers}
          subtext={`${kpis.restrictedCustomers} restricted in scope`}
          icon={<TrendingUp className="w-4 h-4" />}
        />

        <StatCard
          label="Repeat Rate"
          tone="default"
          loading={loading}
          errorMessage={errorMessage}
          value={
            kpis.repeatPurchaseRatePercent !== null
              ? `${kpis.repeatPurchaseRatePercent}%`
              : 'Unavailable'
          }
          subtext={
            kpis.repeatPurchaseRatePercent !== null
              ? 'Returning ÷ purchasing profiles'
              : '0 purchasing profiles loaded'
          }
          icon={<Repeat className="w-4 h-4" />}
        />

        <StatCard
          label="VIP Tier"
          tone="warning"
          loading={loading}
          errorMessage={errorMessage}
          value={kpis.vipCustomersCount}
          subtext={
            canViewSpend && kpis.avgCustomerSpendInr !== null
              ? `Loaded avg spend: ${formatInr(kpis.avgCustomerSpendInr)}`
              : !canViewSpend
                ? 'Spend restricted by role'
                : 'Avg spend unavailable'
          }
          icon={kpis.restrictedCustomers > 0 && kpis.vipCustomersCount === 0 ? <ShieldAlert className="w-4 h-4" /> : <Award className="w-4 h-4" />}
        />
      </div>
    </section>
  );
}

