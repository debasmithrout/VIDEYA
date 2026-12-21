import type { BadgeTone } from '@/components/common/AdminPrimitives';
import {
  ALL_ADMIN_RETURN_STATUSES,
  ADMIN_RETURN_REASON_LABELS,
  type AdminReturnReason,
  type AdminReturnStatus,
  type AdminReturnSummaryDto,
} from '@/types/returns';

export type ReturnLifecycleGroup =
  | 'pending_review'
  | 'reverse_logistics'
  | 'qc_verification'
  | 'refund_settlement'
  | 'completed'
  | 'declined';

export const RETURN_STATUS_META: Record<
  AdminReturnStatus,
  {
    label: string;
    tone: BadgeTone;
    group: ReturnLifecycleGroup;
    color: string;
  }
> = {
  Requested: {
    label: 'Requested',
    tone: 'warning',
    group: 'pending_review',
    color: '#D97706',
  },
  Approved: {
    label: 'Approved',
    tone: 'accent',
    group: 'reverse_logistics',
    color: '#0A84FF',
  },
  'Pickup Scheduled': {
    label: 'Pickup Scheduled',
    tone: 'accent',
    group: 'reverse_logistics',
    color: '#0284C7',
  },
  'In Transit': {
    label: 'In Transit',
    tone: 'navy',
    group: 'reverse_logistics',
    color: '#1D4ED8',
  },
  Received: {
    label: 'Received',
    tone: 'accent',
    group: 'qc_verification',
    color: '#2563EB',
  },
  'Inspection Pending': {
    label: 'Inspection Pending',
    tone: 'warning',
    group: 'qc_verification',
    color: '#EA580C',
  },
  'Inspection Passed': {
    label: 'Inspection Passed',
    tone: 'success',
    group: 'qc_verification',
    color: '#16A34A',
  },
  'Inspection Failed': {
    label: 'Inspection Failed',
    tone: 'error',
    group: 'qc_verification',
    color: '#DC2626',
  },
  'Refund Pending': {
    label: 'Refund Pending',
    tone: 'fuchsia',
    group: 'refund_settlement',
    color: '#DB0D75',
  },
  Refunded: {
    label: 'Refunded',
    tone: 'success',
    group: 'completed',
    color: '#15803D',
  },
  Closed: {
    label: 'Closed',
    tone: 'neutral',
    group: 'completed',
    color: '#475569',
  },
  Rejected: {
    label: 'Rejected',
    tone: 'error',
    group: 'declined',
    color: '#B91C1C',
  },
  Cancelled: {
    label: 'Cancelled',
    tone: 'neutral',
    group: 'declined',
    color: '#64748B',
  },
};

export type ReturnMediaKind = 'image' | 'video' | 'unsafe';

export function classifyReturnMediaUrl(rawUrl: string): ReturnMediaKind {
  const clean = (rawUrl ?? '').trim();
  if (!clean) return 'unsafe';
  const lower = clean.toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('data:text/')) {
    return 'unsafe';
  }
  const allowedProtocol =
    lower.startsWith('https://') ||
    lower.startsWith('http://') ||
    lower.startsWith('/') ||
    lower.startsWith('data:image/') ||
    lower.startsWith('data:video/');
  if (!allowedProtocol) return 'unsafe';

  if (
    lower.includes('/video/upload/') ||
    /\.(mp4|webm|mov|m4v|ogg)(\?.*)?$/i.test(lower) ||
    lower.startsWith('data:video/')
  ) {
    return 'video';
  }
  return 'image';
}

export function formatReturnTimestampIst(iso: string): string {
  if (!iso) return '—';
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso;
  return (
    new Date(ms).toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }) + ' IST'
  );
}

export function toIstDayKey(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(ms));
}

export interface ReturnsLoadedKpis {
  loadedCount: number;
  pendingReviewCount: number;
  reverseLogisticsCount: number;
  qcVerificationCount: number;
  refundPendingCount: number;
  refundedCount: number;
  declinedCount: number;
  requestedEstimateInr: number;
  approvedPipelineInr: number;
  settledRefundedInr: number;
}

export interface ReturnStatusSlice {
  status: AdminReturnStatus;
  count: number;
  color: string;
  percentage: number;
}

export interface ReturnReasonSlice {
  reason: AdminReturnReason;
  label: string;
  count: number;
  estimatedInr: number;
  percentage: number;
}

export interface ReturnTrendPoint {
  dayKey: string;
  label: string;
  totalCount: number;
  pendingOrQcCount: number;
  settledCount: number;
}

export interface ReturnsAnalyticsSummary {
  kpis: ReturnsLoadedKpis;
  statusDistribution: ReturnStatusSlice[];
  reasonDistribution: ReturnReasonSlice[];
  trendPoints: ReturnTrendPoint[];
}

const APPROVED_PIPELINE_STATUSES = new Set<AdminReturnStatus>([
  'Approved',
  'Pickup Scheduled',
  'In Transit',
  'Received',
  'Inspection Pending',
  'Inspection Passed',
  'Refund Pending',
]);

export function computeReturnsAnalytics(
  items: AdminReturnSummaryDto[]
): ReturnsAnalyticsSummary {
  const statusMap = new Map<AdminReturnStatus, number>();
  for (const s of ALL_ADMIN_RETURN_STATUSES) {
    statusMap.set(s, 0);
  }

  const reasonMap = new Map<AdminReturnReason, { count: number; estimatedInr: number }>();
  const dayMap = new Map<
    string,
    { totalCount: number; pendingOrQcCount: number; settledCount: number }
  >();

  let pendingReviewCount = 0;
  let reverseLogisticsCount = 0;
  let qcVerificationCount = 0;
  let refundPendingCount = 0;
  let refundedCount = 0;
  let declinedCount = 0;

  let requestedEstimateInr = 0;
  let approvedPipelineInr = 0;
  let settledRefundedInr = 0;

  for (const item of items) {
    statusMap.set(item.status, (statusMap.get(item.status) ?? 0) + 1);

    const meta = RETURN_STATUS_META[item.status];
    if (meta.group === 'pending_review') pendingReviewCount += 1;
    else if (meta.group === 'reverse_logistics') reverseLogisticsCount += 1;
    else if (meta.group === 'qc_verification') qcVerificationCount += 1;
    else if (meta.group === 'refund_settlement') refundPendingCount += 1;
    else if (item.status === 'Refunded') refundedCount += 1;
    else if (meta.group === 'declined') declinedCount += 1;

    if (item.status === 'Requested') {
      requestedEstimateInr += item.estimatedRefundInr;
    } else if (APPROVED_PIPELINE_STATUSES.has(item.status)) {
      approvedPipelineInr += item.estimatedRefundInr;
    } else if (item.status === 'Refunded') {
      settledRefundedInr += item.estimatedRefundInr;
    }

    const existingReason = reasonMap.get(item.reason) ?? { count: 0, estimatedInr: 0 };
    existingReason.count += 1;
    existingReason.estimatedInr += item.estimatedRefundInr;
    reasonMap.set(item.reason, existingReason);

    const dayKey = toIstDayKey(item.createdAt);
    if (dayKey) {
      const bucket = dayMap.get(dayKey) ?? {
        totalCount: 0,
        pendingOrQcCount: 0,
        settledCount: 0,
      };
      bucket.totalCount += 1;
      if (meta.group === 'pending_review' || meta.group === 'qc_verification') {
        bucket.pendingOrQcCount += 1;
      }
      if (item.status === 'Refunded' || item.status === 'Closed') {
        bucket.settledCount += 1;
      }
      dayMap.set(dayKey, bucket);
    }
  }

  const total = items.length;
  const statusDistribution: ReturnStatusSlice[] = ALL_ADMIN_RETURN_STATUSES.map((status) => {
    const count = statusMap.get(status) ?? 0;
    return {
      status,
      count,
      color: RETURN_STATUS_META[status].color,
      percentage: total > 0 ? Math.round((count / total) * 100) : 0,
    };
  }).filter((s) => s.count > 0);

  const reasonDistribution: ReturnReasonSlice[] = Array.from(reasonMap.entries())
    .map(([reason, data]) => ({
      reason,
      label: ADMIN_RETURN_REASON_LABELS[reason] ?? reason,
      count: data.count,
      estimatedInr: data.estimatedInr,
      percentage: total > 0 ? Math.round((data.count / total) * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count || b.estimatedInr - a.estimatedInr);

  const trendPoints: ReturnTrendPoint[] = Array.from(dayMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dayKey, counts]) => {
      const parsed = Date.parse(`${dayKey}T00:00:00+05:30`);
      const label = Number.isNaN(parsed)
        ? dayKey
        : new Date(parsed).toLocaleDateString('en-IN', {
            timeZone: 'Asia/Kolkata',
            day: '2-digit',
            month: 'short',
          });
      return {
        dayKey,
        label,
        totalCount: counts.totalCount,
        pendingOrQcCount: counts.pendingOrQcCount,
        settledCount: counts.settledCount,
      };
    });

  return {
    kpis: {
      loadedCount: total,
      pendingReviewCount,
      reverseLogisticsCount,
      qcVerificationCount,
      refundPendingCount,
      refundedCount,
      declinedCount,
      requestedEstimateInr,
      approvedPipelineInr,
      settledRefundedInr,
    },
    statusDistribution,
    reasonDistribution,
    trendPoints,
  };
}

export function getVerificationQueueMeta(
  status: AdminReturnStatus
): { priority: number; actionLabel: string; tone: BadgeTone } | null {
  switch (status) {
    case 'Requested':
      return { priority: 1, actionLabel: 'Approve or Reject', tone: 'warning' };
    case 'Inspection Pending':
    case 'Received':
      return { priority: 2, actionLabel: 'Warehouse QC Grading', tone: 'accent' };
    case 'Inspection Passed':
      return { priority: 3, actionLabel: 'Restock / Cashfree Settlement', tone: 'success' };
    case 'Refund Pending':
      return { priority: 4, actionLabel: 'Reconcile Cashfree Refund', tone: 'fuchsia' };
    case 'Approved':
    case 'Pickup Scheduled':
    case 'In Transit':
      return { priority: 5, actionLabel: 'Pickup / Warehouse Receipt', tone: 'navy' };
    default:
      return null;
  }
}
