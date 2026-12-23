import { BarChart3, Truck } from 'lucide-react';
import { SectionCard } from '@/components/common/AdminPrimitives';
import type {
  CourierBreakdownRow,
  ShipmentQuickChip,
  ShipmentStatusSlice,
} from '@/components/shipping/shippingDisplayHelpers';

export function ShippingCharts({
  statusSlices,
  courierRows,
  activeChip,
  onSelectChip,
  totalShipments,
}: {
  statusSlices: ShipmentStatusSlice[];
  courierRows: CourierBreakdownRow[];
  activeChip: ShipmentQuickChip;
  onSelectChip: (chip: ShipmentQuickChip) => void;
  totalShipments: number;
}) {
  return (
    <section
      aria-label="Shipping Status and Courier Analytics"
      className="grid grid-cols-1 lg:grid-cols-2 gap-4"
    >
      <SectionCard
        title="Shipment Lifecycle Distribution"
        action={
          <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#64748B]">
            <BarChart3 className="w-3.5 h-3.5 text-[#0A84FF]" />
            Status Mix
          </span>
        }
      >
        <p className="text-xs text-[#64748B] mb-3">
          Mutually exclusive shipment stages across {totalShipments} tracked records. Click to filter.
        </p>
        {statusSlices.length === 0 ? (
          <p className="text-xs text-[#64748B] py-8 text-center">
            No shipment status data loaded.
          </p>
        ) : (
          <div className="space-y-2.5">
            {statusSlices.map((slice) => {
              const selected = activeChip === slice.id;
              return (
                <button
                  key={slice.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onSelectChip(selected ? 'all' : slice.id)}
                  className={`w-full text-left p-2 rounded-[8px] border transition-colors cursor-pointer ${
                    selected
                      ? 'border-[#0A84FF] bg-[#0A84FF]/6'
                      : 'border-transparent hover:bg-[#F8FAFC]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs mb-1">
                    <span className="font-medium text-[#111827] flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: slice.color }}
                      />
                      {slice.label}
                    </span>
                    <span className="font-mono text-[11px] text-[#64748B] tabular-nums">
                      <strong className="text-[#111827]">{slice.count}</strong> ({slice.percentage}%)
                    </span>
                  </div>
                  <div className="h-2 w-full bg-[#F1F5F9] rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.max(slice.percentage, 6)}%`,
                        backgroundColor: slice.color,
                      }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="Courier Partner Volume"
        action={
          <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#64748B]">
            <Truck className="w-3.5 h-3.5 text-[#0A84FF]" />
            {courierRows.length} Partner{courierRows.length === 1 ? '' : 's'}
          </span>
        }
      >
        <p className="text-xs text-[#64748B] mb-3">
          Observed shipment volume per logistics partner without estimated SLA scores.
        </p>
        {courierRows.length === 0 ? (
          <p className="text-xs text-[#64748B] py-8 text-center">
            No courier assignments recorded.
          </p>
        ) : (
          <div className="space-y-3">
            {courierRows.map((row) => (
              <div
                key={row.courierName}
                className="p-2.5 rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#111827]">
                    {row.courierName}
                  </span>
                  <span className="font-mono text-[11px] text-[#64748B] tabular-nums">
                    <strong className="text-[#111827]">{row.totalShipments}</strong> shipment
                    {row.totalShipments === 1 ? '' : 's'} ({row.percentage}%)
                  </span>
                </div>
                <div className="h-1.5 w-full bg-[#E2E8F0] rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#101820]"
                    style={{ width: `${Math.max(row.percentage, 8)}%` }}
                  />
                </div>
                <div className="flex flex-wrap gap-3 text-[11px] text-[#64748B]">
                  <span className="text-[#16A34A] font-medium">
                    Delivered: <strong className="font-mono">{row.deliveredCount}</strong>
                  </span>
                  <span className="text-[#0A84FF] font-medium">
                    In Transit / OFD: <strong className="font-mono">{row.inTransitCount}</strong>
                  </span>
                  <span>
                    Pickup / Exception:{' '}
                    <strong className="font-mono text-[#111827]">
                      {row.pendingOrExceptionCount}
                    </strong>
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </SectionCard>
    </section>
  );
}
