import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  IndianRupee,
  RotateCcw,
  Truck,
} from 'lucide-react';
import { StatCard } from '@/components/common/AdminPrimitives';
import type { ReturnsLoadedKpis } from '@/components/returns/returnDisplayHelpers';
import { formatRupeesInr } from '@/services/adminReturnsService';

export function ReturnsKpiCards({
  kpis,
  totalServerCount,
  loading,
  errorMessage,
  scopeLabel,
}: {
  kpis: ReturnsLoadedKpis;
  totalServerCount: number;
  loading: boolean;
  errorMessage?: string | null;
  scopeLabel: string;
}) {
  return (
    <section aria-label="Returns Operations KPIs" className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <StatCard
          label="Returns in View"
          tone="accent"
          loading={loading}
          errorMessage={errorMessage}
          value={totalServerCount}
          subtext={`${kpis.loadedCount} loaded · ${scopeLabel}`}
          icon={<RotateCcw className="w-4 h-4" />}
        />

        <StatCard
          label="Pending Review"
          tone={kpis.pendingReviewCount > 0 ? 'warning' : 'default'}
          loading={loading}
          errorMessage={errorMessage}
          value={kpis.pendingReviewCount}
          subtext={`Est. ${formatRupeesInr(kpis.requestedEstimateInr)} requested`}
          icon={<Clock className="w-4 h-4" />}
        />

        <StatCard
          label="Verification & QC"
          tone={kpis.qcVerificationCount > 0 ? 'accent' : 'default'}
          loading={loading}
          errorMessage={errorMessage}
          value={kpis.qcVerificationCount}
          subtext="Received + Inspection stages"
          icon={<ClipboardCheck className="w-4 h-4" />}
        />

        <StatCard
          label="Reverse Logistics"
          tone="default"
          loading={loading}
          errorMessage={errorMessage}
          value={kpis.reverseLogisticsCount}
          subtext="Approved / Pickup / In Transit"
          icon={<Truck className="w-4 h-4" />}
        />

        <StatCard
          label="Refund Pipeline"
          tone={kpis.refundPendingCount > 0 ? 'warning' : 'default'}
          loading={loading}
          errorMessage={errorMessage}
          value={formatRupeesInr(kpis.approvedPipelineInr)}
          subtext={`${kpis.refundPendingCount} pending Cashfree settlement`}
          icon={<IndianRupee className="w-4 h-4" />}
        />

        <StatCard
          label="Refunded Value"
          tone="success"
          loading={loading}
          errorMessage={errorMessage}
          value={formatRupeesInr(kpis.settledRefundedInr)}
          subtext={`${kpis.refundedCount} settled · ${kpis.declinedCount} declined/cancelled`}
          icon={<CheckCircle2 className="w-4 h-4" />}
        />
      </div>
    </section>
  );
}
