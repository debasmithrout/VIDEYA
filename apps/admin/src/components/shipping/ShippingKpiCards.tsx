import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileWarning,
  Navigation,
  Package,
} from 'lucide-react';
import { StatCard } from '@/components/common/AdminPrimitives';
import type { ShippingOverviewMetrics } from '@/components/shipping/shippingDisplayHelpers';

export function ShippingKpiCards({
  metrics,
  loading,
  errorMessage,
}: {
  metrics: ShippingOverviewMetrics;
  loading: boolean;
  errorMessage?: string | null;
}) {
  return (
    <section aria-label="Shipping & Delivery KPIs" className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <StatCard
          label="Tracked Shipments"
          tone="accent"
          loading={loading}
          errorMessage={errorMessage}
          value={metrics.totalShipments}
          subtext="Shipment records (distinct from order totals)"
          icon={<Package className="w-4 h-4" />}
        />

        <StatCard
          label="Awaiting Manifest"
          tone={metrics.pendingManifestCount > 0 ? 'warning' : 'default'}
          loading={loading}
          errorMessage={errorMessage}
          value={metrics.pendingManifestCount}
          subtext={`${metrics.manifestedReadyCount} manifested, ready for pickup`}
          icon={<Clock className="w-4 h-4" />}
        />

        <StatCard
          label="Active Transit"
          tone="default"
          loading={loading}
          errorMessage={errorMessage}
          value={metrics.inTransitCount + metrics.outForDeliveryCount}
          subtext={`${metrics.inTransitCount} in transit · ${metrics.outForDeliveryCount} out for delivery`}
          icon={<Navigation className="w-4 h-4" />}
        />

        <StatCard
          label="Delivered"
          tone="success"
          loading={loading}
          errorMessage={errorMessage}
          value={metrics.deliveredCount}
          subtext="Confirmed carrier delivery"
          icon={<CheckCircle2 className="w-4 h-4" />}
        />

        <StatCard
          label="RTO / Cancelled"
          tone={metrics.rtoOrCancelledCount > 0 ? 'error' : 'default'}
          loading={loading}
          errorMessage={errorMessage}
          value={metrics.rtoOrCancelledCount}
          subtext="Return-to-origin & cancelled dispatches"
          icon={<AlertTriangle className="w-4 h-4" />}
        />

        <StatCard
          label="Missing Tracking"
          tone={metrics.missingTrackingCount > 0 ? 'warning' : 'default'}
          loading={loading}
          errorMessage={errorMessage}
          value={metrics.missingTrackingCount}
          subtext="Active shipments without assigned AWB"
          icon={<FileWarning className="w-4 h-4" />}
        />
      </div>
    </section>
  );
}
