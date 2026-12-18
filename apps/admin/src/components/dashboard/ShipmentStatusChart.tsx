import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { EmptyState, SectionCard, SkeletonBlock } from '@/components/common/AdminPrimitives';
import type { ShipmentRecord } from '@/types/admin';

export type ShipmentBucketKey =
  | 'pending'
  | 'shipped'
  | 'in_transit'
  | 'delivered'
  | 'returned'
  | 'cancelled';

export interface ShipmentSegment {
  key: ShipmentBucketKey;
  label: string;
  count: number;
  pct: number;
  color: string;
}

const BUCKET_META: Array<{ key: ShipmentBucketKey; label: string; color: string }> = [
  { key: 'pending', label: 'Pending', color: '#D97706' },
  { key: 'shipped', label: 'Shipped', color: '#38BDF8' },
  { key: 'in_transit', label: 'In transit', color: '#0A84FF' },
  { key: 'delivered', label: 'Delivered', color: '#16A34A' },
  { key: 'returned', label: 'Returned', color: '#8B5CF6' },
  { key: 'cancelled', label: 'Cancelled', color: '#DC2626' },
];

export function classifyShipmentRecord(s: ShipmentRecord): ShipmentBucketKey {
  if (s.dispatchStatus === 'cancelled') return 'cancelled';
  if (s.deliveryStatus === 'rto') return 'returned';
  if (s.deliveryStatus === 'delivered') return 'delivered';
  if (s.deliveryStatus === 'in_transit' || s.deliveryStatus === 'out_for_delivery') {
    return 'in_transit';
  }
  if (s.dispatchStatus === 'dispatched' || s.dispatchStatus === 'manifested') {
    return 'shipped';
  }
  return 'pending';
}

export function buildShipmentSegments(shipments: ShipmentRecord[]): {
  total: number;
  segments: ShipmentSegment[];
} {
  const counts: Record<ShipmentBucketKey, number> = {
    pending: 0,
    shipped: 0,
    in_transit: 0,
    delivered: 0,
    returned: 0,
    cancelled: 0,
  };

  shipments.forEach((rec) => {
    counts[classifyShipmentRecord(rec)] += 1;
  });

  const total = shipments.length;
  const segments = BUCKET_META.map((meta) => {
    const count = counts[meta.key];
    return {
      key: meta.key,
      label: meta.label,
      count,
      pct: total > 0 ? Math.round((count / total) * 100) : 0,
      color: meta.color,
    };
  });

  return { total, segments };
}

export function ShipmentStatusChart({
  shipments,
  loading = false,
}: {
  shipments: ShipmentRecord[];
  loading?: boolean;
}) {
  const [hoveredKey, setHoveredKey] = useState<ShipmentBucketKey | null>(null);
  const { total, segments } = useMemo(() => buildShipmentSegments(shipments), [shipments]);

  const nonZeroSegments = segments.filter((s) => s.count > 0);
  const activeSegment = nonZeroSegments.find((s) => s.key === hoveredKey) ?? null;

  // SVG Donut ring geometry
  const SIZE = 180;
  const CENTER = SIZE / 2;
  const RADIUS = 66;
  const STROKE = 20;
  const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

  let cumulativeOffset = 0;

  return (
    <SectionCard
      eyebrow="LOGISTICS & DISPATCH"
      title="Shipment Status"
      className="h-full flex flex-col justify-between"
      action={
        <Link
          to="/shipping"
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#0A84FF] hover:text-[#0066CC]"
        >
          Shipping <ArrowUpRight className="w-3.5 h-3.5" />
        </Link>
      }
    >
      {loading ? (
        <div className="flex flex-col items-center justify-center py-6 gap-4" role="status" aria-label="Loading shipment breakdown">
          <SkeletonBlock className="w-36 h-36 rounded-full" />
          <SkeletonBlock className="w-full h-16 rounded-[8px]" />
        </div>
      ) : total === 0 ? (
        <EmptyState
          title="No Shipments Loaded"
          message="Connect `/api/v1/admin/shipping` to inspect live courier breakdown."
        />
      ) : (
        <div className="flex flex-col items-center gap-4">
          {/* Interactive Donut Chart */}
          <div className="relative flex items-center justify-center">
            <svg
              width={SIZE}
              height={SIZE}
              viewBox={`0 0 ${SIZE} ${SIZE}`}
              role="img"
              aria-label={`Shipment distribution donut across ${total} total shipments`}
              className="overflow-visible"
            >
              <circle
                cx={CENTER}
                cy={CENTER}
                r={RADIUS}
                fill="none"
                stroke="#F1F5F9"
                strokeWidth={STROKE}
              />
              {nonZeroSegments.map((seg) => {
                const segLength = (seg.count / total) * CIRCUMFERENCE;
                const dashArray = `${segLength} ${CIRCUMFERENCE}`;
                const dashOffset = -cumulativeOffset;
                cumulativeOffset += segLength;
                const isActive = hoveredKey === seg.key;

                return (
                  <circle
                    key={seg.key}
                    cx={CENTER}
                    cy={CENTER}
                    r={RADIUS}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth={isActive ? STROKE + 4 : STROKE}
                    strokeDasharray={dashArray}
                    strokeDashoffset={dashOffset}
                    transform={`rotate(-90 ${CENTER} ${CENTER})`}
                    tabIndex={0}
                    role="button"
                    aria-label={`${seg.label}: ${seg.count} shipments (${seg.pct}%)`}
                    className="cursor-pointer transition-all duration-150 focus:outline-none"
                    onMouseEnter={() => setHoveredKey(seg.key)}
                    onFocus={() => setHoveredKey(seg.key)}
                    onMouseLeave={() => setHoveredKey(null)}
                    onBlur={() => setHoveredKey(null)}
                  />
                );
              })}
            </svg>

            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center px-4">
              <span className="text-[10px] font-mono uppercase tracking-[0.12em] text-[#64748B]">
                {activeSegment ? activeSegment.label : 'Total'}
              </span>
              <span className="font-editorial text-2xl font-bold text-[#111827] tabular-nums leading-tight">
                {activeSegment ? activeSegment.count : total}
              </span>
              <span className="font-mono text-[10px] font-semibold text-[#0A84FF] tabular-nums">
                {activeSegment ? `${activeSegment.pct}%` : 'Shipments'}
              </span>
            </div>
          </div>

          {/* Clear Legend with Counts & Percentages */}
          <ul className="w-full space-y-1.5 text-xs">
            {segments.map((seg) => {
              const highlighted = hoveredKey === seg.key;
              return (
                <li
                  key={seg.key}
                  onMouseEnter={() => seg.count > 0 && setHoveredKey(seg.key)}
                  onMouseLeave={() => setHoveredKey(null)}
                  className={`flex items-center justify-between px-2.5 py-1.5 rounded-[8px] transition-colors ${
                    highlighted ? 'bg-[#F1F5F9]' : 'bg-transparent'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 text-[#111827] font-medium">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: seg.color }}
                    />
                    {seg.label}
                  </span>
                  <span className="font-mono text-[11px] tabular-nums">
                    <strong className="text-[#111827]">{seg.count}</strong>{' '}
                    <span className="text-[#64748B]">({seg.pct}%)</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </SectionCard>
  );
}
