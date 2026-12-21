import { Layers } from 'lucide-react';
import { EmptyState, SectionCard, SkeletonBlock } from '@/components/common/AdminPrimitives';
import {
  type CustomerFilterCriteria,
  type CustomerSegmentBucket,
  computeCustomerSegmentation,
} from '@/components/customers/customerDisplayHelpers';
import type { AdminCustomer } from '@/types/admin';

function SegmentGroupPanel({
  title,
  subtitle,
  buckets,
  onFilterSelect,
}: {
  title: string;
  subtitle: string;
  buckets: CustomerSegmentBucket[];
  onFilterSelect?: (patch: Partial<CustomerFilterCriteria>) => void;
}) {
  return (
    <div className="p-3.5 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] space-y-2.5">
      <div>
        <h3 className="text-xs font-bold text-[#111827] uppercase tracking-[0.06em]">{title}</h3>
        <p className="text-[11px] text-[#64748B]">{subtitle}</p>
      </div>

      <div className="space-y-2">
        {buckets.map((bucket) => (
          <button
            key={bucket.id}
            type="button"
            disabled={!onFilterSelect || !bucket.filterPatch}
            onClick={() => bucket.filterPatch && onFilterSelect?.(bucket.filterPatch)}
            className="w-full text-left group cursor-pointer disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A84FF] rounded-[6px] p-1 -m-1"
            title={bucket.criteriaNote}
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-[#111827] group-hover:text-[#0A84FF] transition-colors truncate">
                {bucket.label}
              </span>
              <span className="font-mono text-[11px] font-semibold text-[#475569] tabular-nums shrink-0">
                <strong className="text-[#111827]">{bucket.count}</strong> ({bucket.percent}%)
              </span>
            </div>
            <div className="mt-1 h-2 rounded-full bg-[#E2E8F0] overflow-hidden">
              <div
                className="h-full rounded-full transition-[width] duration-200"
                style={{
                  width: `${bucket.count > 0 ? Math.max(4, bucket.percent) : 0}%`,
                  backgroundColor: bucket.color,
                }}
              />
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

export function CustomerSegmentationChart({
  customers,
  loading,
  onApplySegmentFilter,
}: {
  customers: AdminCustomer[];
  loading: boolean;
  onApplySegmentFilter?: (patch: Partial<CustomerFilterCriteria>) => void;
}) {
  const { purchaseCadence, lifecycleStatus } = computeCustomerSegmentation(customers);

  return (
    <SectionCard
      eyebrow="NON-OVERLAPPING DIMENSIONS"
      title="Customer Segmentation"
      action={
        <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#64748B]">
          <Layers className="w-3.5 h-3.5 text-[#0A84FF]" />
          Click bar to filter directory
        </span>
      }
    >
      {loading ? (
        <div className="space-y-3 py-2" role="status" aria-label="Loading customer segmentation">
          <SkeletonBlock className="h-28 w-full rounded-[10px]" />
          <SkeletonBlock className="h-28 w-full rounded-[10px]" />
        </div>
      ) : customers.length === 0 ? (
        <EmptyState
          title="Segmentation Unavailable"
          message="Load verified customer profiles to inspect purchase cadence and lifecycle segmentation."
        />
      ) : (
        <div className="space-y-3">
          <SegmentGroupPanel
            title="Purchase Frequency"
            subtitle="Mutually exclusive breakdown by recorded order count (loaded scope)"
            buckets={purchaseCadence}
            onFilterSelect={onApplySegmentFilter}
          />
          <SegmentGroupPanel
            title="Account Lifecycle Status"
            subtitle="Mutually exclusive breakdown by account status flag"
            buckets={lifecycleStatus}
            onFilterSelect={onApplySegmentFilter}
          />
        </div>
      )}
    </SectionCard>
  );
}

