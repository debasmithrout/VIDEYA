import type { BadgeTone } from '@/components/common/AdminPrimitives';
import {
  parseIstOrIsoTimestamp,
  SHIPPING_STATUS_META,
} from '@/components/orders/orderDisplayHelpers';
import type { AdminOrder, ShipmentRecord } from '@/types/admin';

export type ShipmentQuickChip =
  | 'all'
  | 'pending_pickup'
  | 'in_transit'
  | 'out_for_delivery'
  | 'delivered'
  | 'exceptions';

export type ShipmentSortOption = 'newest' | 'oldest' | 'courier' | 'orderNumber';

export interface ShipmentFilterCriteria {
  query: string;
  chip: ShipmentQuickChip;
  dispatchStatus: 'all' | ShipmentRecord['dispatchStatus'];
  deliveryStatus: 'all' | ShipmentRecord['deliveryStatus'];
  courier: string;
  sort: ShipmentSortOption;
}

export interface ShippingOverviewMetrics {
  totalShipments: number;
  pendingManifestCount: number;
  manifestedReadyCount: number;
  inTransitCount: number;
  outForDeliveryCount: number;
  deliveredCount: number;
  rtoOrCancelledCount: number;
  missingTrackingCount: number;
  attentionCount: number;
}

export interface ShipmentStatusSlice {
  id: ShipmentQuickChip;
  label: string;
  count: number;
  percentage: number;
  color: string;
}

export interface CourierBreakdownRow {
  courierName: string;
  totalShipments: number;
  deliveredCount: number;
  inTransitCount: number;
  pendingOrExceptionCount: number;
  percentage: number;
}

export function getShipmentExceptionReason(s: ShipmentRecord): {
  label: string;
  tone: BadgeTone;
} | null {
  if (s.deliveryStatus === 'rto') {
    return { label: 'RTO Returned to Origin', tone: 'error' };
  }
  if (s.dispatchStatus === 'cancelled') {
    return { label: 'Dispatch Cancelled', tone: 'error' };
  }
  if (s.dispatchStatus === 'pending_pickup') {
    return { label: 'Awaiting Manifest Pickup', tone: 'warning' };
  }
  if (!s.trackingNumber || !s.trackingNumber.trim()) {
    return { label: 'Tracking AWB Missing', tone: 'warning' };
  }
  return null;
}

export function computeShippingOverview(
  shipments: ShipmentRecord[]
): ShippingOverviewMetrics {
  let pendingManifestCount = 0;
  let manifestedReadyCount = 0;
  let inTransitCount = 0;
  let outForDeliveryCount = 0;
  let deliveredCount = 0;
  let rtoOrCancelledCount = 0;
  let missingTrackingCount = 0;
  let attentionCount = 0;

  for (const s of shipments) {
    if (s.dispatchStatus === 'pending_pickup') pendingManifestCount += 1;
    if (s.dispatchStatus === 'manifested' && s.deliveryStatus === 'not_shipped') {
      manifestedReadyCount += 1;
    }
    if (s.deliveryStatus === 'in_transit') inTransitCount += 1;
    if (s.deliveryStatus === 'out_for_delivery') outForDeliveryCount += 1;
    if (s.deliveryStatus === 'delivered') deliveredCount += 1;
    if (s.deliveryStatus === 'rto' || s.dispatchStatus === 'cancelled') {
      rtoOrCancelledCount += 1;
    }
    if (
      s.dispatchStatus !== 'cancelled' &&
      (!s.trackingNumber || !s.trackingNumber.trim())
    ) {
      missingTrackingCount += 1;
    }
    if (getShipmentExceptionReason(s) !== null) {
      attentionCount += 1;
    }
  }

  return {
    totalShipments: shipments.length,
    pendingManifestCount,
    manifestedReadyCount,
    inTransitCount,
    outForDeliveryCount,
    deliveredCount,
    rtoOrCancelledCount,
    missingTrackingCount,
    attentionCount,
  };
}

export function buildShippingChartsData(shipments: ShipmentRecord[]): {
  statusSlices: ShipmentStatusSlice[];
  courierRows: CourierBreakdownRow[];
} {
  const m = computeShippingOverview(shipments);
  const total = shipments.length;

  // Mutually exclusive primary stage buckets across loaded shipments
  let awaitingDispatch = 0;
  let inTransit = 0;
  let outForDelivery = 0;
  let delivered = 0;
  let rtoOrCancelled = 0;

  const courierMap = new Map<
    string,
    {
      total: number;
      delivered: number;
      inTransit: number;
      attention: number;
    }
  >();

  for (const s of shipments) {
    if (s.deliveryStatus === 'rto' || s.dispatchStatus === 'cancelled') {
      rtoOrCancelled += 1;
    } else if (s.deliveryStatus === 'delivered') {
      delivered += 1;
    } else if (s.deliveryStatus === 'out_for_delivery') {
      outForDelivery += 1;
    } else if (s.deliveryStatus === 'in_transit') {
      inTransit += 1;
    } else {
      awaitingDispatch += 1;
    }

    const courier = (s.courierName ?? '').trim() || 'Unassigned Courier';
    const c = courierMap.get(courier) ?? {
      total: 0,
      delivered: 0,
      inTransit: 0,
      attention: 0,
    };
    c.total += 1;
    if (s.deliveryStatus === 'delivered') c.delivered += 1;
    else if (
      s.deliveryStatus === 'in_transit' ||
      s.deliveryStatus === 'out_for_delivery'
    ) {
      c.inTransit += 1;
    } else {
      c.attention += 1;
    }
    courierMap.set(courier, c);
  }

  const pct = (count: number) => (total > 0 ? Math.round((count / total) * 100) : 0);

  const statusSlices: ShipmentStatusSlice[] = [
    {
      id: 'pending_pickup' as const,
      label: `Awaiting Dispatch (${m.pendingManifestCount} pickup + ${m.manifestedReadyCount} manifested)`,
      count: awaitingDispatch,
      percentage: pct(awaitingDispatch),
      color: '#D97706',
    },
    {
      id: 'in_transit' as const,
      label: 'In Transit',
      count: inTransit,
      percentage: pct(inTransit),
      color: '#0A84FF',
    },
    {
      id: 'out_for_delivery' as const,
      label: 'Out for Delivery',
      count: outForDelivery,
      percentage: pct(outForDelivery),
      color: '#0284C7',
    },
    {
      id: 'delivered' as const,
      label: 'Delivered',
      count: delivered,
      percentage: pct(delivered),
      color: '#16A34A',
    },
    {
      id: 'exceptions' as const,
      label: 'RTO / Cancelled',
      count: rtoOrCancelled,
      percentage: pct(rtoOrCancelled),
      color: '#DC2626',
    },
  ].filter((slice) => slice.count > 0);

  const courierRows: CourierBreakdownRow[] = Array.from(courierMap.entries())
    .map(([courierName, counts]) => ({
      courierName,
      totalShipments: counts.total,
      deliveredCount: counts.delivered,
      inTransitCount: counts.inTransit,
      pendingOrExceptionCount: counts.attention,
      percentage: pct(counts.total),
    }))
    .sort((a, b) => b.totalShipments - a.totalShipments || a.courierName.localeCompare(b.courierName));

  return { statusSlices, courierRows };
}

export function filterAndSortShipments(
  shipments: ShipmentRecord[],
  criteria: ShipmentFilterCriteria
): ShipmentRecord[] {
  const q = criteria.query.trim().toLowerCase();

  const filtered = shipments.filter((s) => {
    if (criteria.chip === 'pending_pickup' && s.dispatchStatus !== 'pending_pickup') {
      return false;
    }
    if (criteria.chip === 'in_transit' && s.deliveryStatus !== 'in_transit') {
      return false;
    }
    if (criteria.chip === 'out_for_delivery' && s.deliveryStatus !== 'out_for_delivery') {
      return false;
    }
    if (criteria.chip === 'delivered' && s.deliveryStatus !== 'delivered') {
      return false;
    }
    if (criteria.chip === 'exceptions' && getShipmentExceptionReason(s) === null) {
      return false;
    }

    if (
      criteria.dispatchStatus !== 'all' &&
      s.dispatchStatus !== criteria.dispatchStatus
    ) {
      return false;
    }
    if (
      criteria.deliveryStatus !== 'all' &&
      s.deliveryStatus !== criteria.deliveryStatus
    ) {
      return false;
    }
    if (
      criteria.courier !== 'all' &&
      (s.courierName || 'Unassigned Courier') !== criteria.courier
    ) {
      return false;
    }

    if (q) {
      const hay = [
        s.orderNumber,
        s.orderId,
        s.customerName,
        s.destinationCity,
        s.courierName,
        s.trackingNumber ?? '',
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }

    return true;
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    if (criteria.sort === 'courier') {
      return a.courierName.localeCompare(b.courierName);
    }
    if (criteria.sort === 'orderNumber') {
      return a.orderNumber.localeCompare(b.orderNumber);
    }
    const ta = parseIstOrIsoTimestamp(a.updatedAtIst);
    const tb = parseIstOrIsoTimestamp(b.updatedAtIst);
    return criteria.sort === 'oldest' ? ta - tb : tb - ta;
  });

  return sorted;
}

export interface ShipmentTimelineStep {
  id: string;
  label: string;
  detail: string;
  state: 'completed' | 'active' | 'pending' | 'exception';
}

export function buildFactualShipmentTimeline(
  shipment: ShipmentRecord,
  _linkedOrder?: AdminOrder
): ShipmentTimelineStep[] {
  const isCancelled = shipment.dispatchStatus === 'cancelled';
  const isRto = shipment.deliveryStatus === 'rto';
  const isDelivered = shipment.deliveryStatus === 'delivered';
  const isOutForDelivery = shipment.deliveryStatus === 'out_for_delivery';
  const isInTransit = shipment.deliveryStatus === 'in_transit';
  const isDispatched = shipment.dispatchStatus === 'dispatched';
  const isManifested = shipment.dispatchStatus === 'manifested' || isDispatched;

  return [
    {
      id: 'manifest',
      label: 'Courier Manifest & AWB Allocation',
      detail: shipment.trackingNumber
        ? `AWB ${shipment.trackingNumber} assigned via ${shipment.courierName}`
        : isCancelled
          ? 'Dispatch cancelled prior to AWB completion'
          : 'Awaiting POST /api/v1/admin/shipping/manifest execution',
      state: isCancelled ? 'exception' : isManifested ? 'completed' : 'active',
    },
    {
      id: 'dispatch',
      label: 'Warehouse Pickup & Dispatch',
      detail: `Dispatch status: ${SHIPPING_STATUS_META[shipment.dispatchStatus].label}`,
      state: isCancelled
        ? 'exception'
        : isDispatched
          ? 'completed'
          : shipment.dispatchStatus === 'manifested'
            ? 'active'
            : 'pending',
    },
    {
      id: 'transit',
      label: 'Linehaul Transit',
      detail: isRto
        ? 'Shipment flagged RTO (Return to Origin)'
        : isInTransit || isOutForDelivery || isDelivered
          ? `Destination: ${shipment.destinationCity}`
          : 'Awaiting carrier transit scan',
      state: isRto
        ? 'exception'
        : isOutForDelivery || isDelivered
          ? 'completed'
          : isInTransit
            ? 'active'
            : 'pending',
    },
    {
      id: 'delivery',
      label: isRto ? 'Return to Origin (RTO)' : 'Final-Mile Delivery & OTP Verification',
      detail: isRto
        ? 'Courier returning parcel to warehouse origin'
        : isDelivered
          ? `Delivered · Updated ${shipment.updatedAtIst}`
          : isOutForDelivery
            ? 'Out for delivery to recipient destination city'
            : 'Awaiting last-mile delivery attempt',
      state: isRto
        ? 'exception'
        : isDelivered
          ? 'completed'
          : isOutForDelivery
            ? 'active'
            : 'pending',
    },
  ];
}
