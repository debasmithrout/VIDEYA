import { parseIstOrIsoTimestamp } from '@/components/orders/orderDisplayHelpers';
import type { ActivityLogEntry, AdminRole } from '@/types/admin';

export type ActivityCategory = 'staff_auth' | 'commerce' | 'config';

export type ActivitySortOption = 'newest' | 'oldest' | 'actor';

export interface ActivityFilterCriteria {
  query: string;
  category: 'all' | ActivityCategory;
  resourceType: string;
  role: 'all' | AdminRole;
  failedOnly: boolean;
  dateFrom: string;
  dateTo: string;
  sort: ActivitySortOption;
}

export function classifyActivityCategory(entry: ActivityLogEntry): ActivityCategory {
  const rt = (entry.resourceType ?? '').toLowerCase();
  const act = (entry.action ?? '').toUpperCase();
  if (
    rt === 'staff' ||
    rt.startsWith('admin_') ||
    /LOGIN|LOGOUT|STAFF|OWNER|SESSION|RECOVERY|PASSWORD/.test(act)
  ) {
    return 'staff_auth';
  }
  if (rt === 'settings' || rt === 'homepage') {
    return 'config';
  }
  return 'commerce';
}

export function isRecordedFailureEvent(entry: ActivityLogEntry): boolean {
  const act = (entry.action ?? '').toUpperCase();
  return /FAILED|REJECT|DENIED|LOCKED|ERROR/.test(act);
}

export function toActivityIstDayKey(raw?: string | null): string {
  const ms = parseIstOrIsoTimestamp(raw ?? '');
  if (!ms) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(ms));
}

export function redactSensitiveLogText(raw?: string | null): string {
  if (!raw) return '—';
  let safe = raw;
  safe = safe.replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]');
  safe = safe.replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[REDACTED_JWT]');
  safe = safe.replace(/"(password|secret|token|hash|otp|cookie|apiKey)"\s*:\s*"[^"]*"/gi, '"$1":"[REDACTED]"');
  return safe;
}

export interface ActivityOverviewMetrics {
  totalEvents: number;
  staffAuthEvents: number;
  commerceEvents: number;
  configEvents: number;
  failedEvents: number;
  distinctActorsCount: number;
}

export interface ActivityTrendPoint {
  dayKey: string;
  label: string;
  total: number;
  staffAuth: number;
  commerce: number;
}

export interface ActivityRoleSlice {
  role: AdminRole;
  count: number;
  percentage: number;
}

export function computeActivityAnalytics(logs: ActivityLogEntry[]): {
  metrics: ActivityOverviewMetrics;
  trendPoints: ActivityTrendPoint[];
  roleSlices: ActivityRoleSlice[];
} {
  let staffAuthEvents = 0;
  let commerceEvents = 0;
  let configEvents = 0;
  let failedEvents = 0;
  const actors = new Set<string>();
  const dayMap = new Map<string, { total: number; staffAuth: number; commerce: number }>();
  const roleMap = new Map<AdminRole, number>();

  for (const log of logs) {
    const cat = classifyActivityCategory(log);
    if (cat === 'staff_auth') staffAuthEvents += 1;
    else if (cat === 'config') configEvents += 1;
    else commerceEvents += 1;

    if (isRecordedFailureEvent(log)) failedEvents += 1;
    actors.add(log.adminId || log.adminName);

    roleMap.set(log.adminRole, (roleMap.get(log.adminRole) ?? 0) + 1);

    const dayKey = toActivityIstDayKey(log.createdAt || log.timestampIst);
    if (dayKey) {
      const b = dayMap.get(dayKey) ?? { total: 0, staffAuth: 0, commerce: 0 };
      b.total += 1;
      if (cat === 'staff_auth') b.staffAuth += 1;
      if (cat === 'commerce') b.commerce += 1;
      dayMap.set(dayKey, b);
    }
  }

  const trendPoints: ActivityTrendPoint[] = Array.from(dayMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dayKey, c]) => {
      const parsed = Date.parse(`${dayKey}T00:00:00+05:30`);
      const label = Number.isNaN(parsed)
        ? dayKey
        : new Date(parsed).toLocaleDateString('en-IN', {
            timeZone: 'Asia/Kolkata',
            day: '2-digit',
            month: 'short',
          });
      return { dayKey, label, ...c };
    });

  const total = logs.length;
  const roleSlices: ActivityRoleSlice[] = Array.from(roleMap.entries())
    .map(([role, count]) => ({
      role,
      count,
      percentage: total > 0 ? Math.round((count / total) * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count);

  return {
    metrics: {
      totalEvents: total,
      staffAuthEvents,
      commerceEvents,
      configEvents,
      failedEvents,
      distinctActorsCount: actors.size,
    },
    trendPoints,
    roleSlices,
  };
}

export function filterAndSortActivityLogs(
  logs: ActivityLogEntry[],
  criteria: ActivityFilterCriteria
): ActivityLogEntry[] {
  const q = criteria.query.trim().toLowerCase();

  const filtered = logs.filter((log) => {
    if (criteria.category !== 'all' && classifyActivityCategory(log) !== criteria.category) {
      return false;
    }
    if (criteria.resourceType !== 'all' && log.resourceType !== criteria.resourceType) {
      return false;
    }
    if (criteria.role !== 'all' && log.adminRole !== criteria.role) {
      return false;
    }
    if (criteria.failedOnly && !isRecordedFailureEvent(log)) {
      return false;
    }
    const dayKey = toActivityIstDayKey(log.createdAt || log.timestampIst);
    if (criteria.dateFrom && (!dayKey || dayKey < criteria.dateFrom)) {
      return false;
    }
    if (criteria.dateTo && (!dayKey || dayKey > criteria.dateTo)) {
      return false;
    }
    if (q) {
      const hay = [
        log.id,
        log.adminId,
        log.adminName,
        log.adminRole,
        log.action,
        log.resourceType,
        log.resourceLabel,
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    if (criteria.sort === 'actor') {
      return a.adminName.localeCompare(b.adminName);
    }
    const ta = parseIstOrIsoTimestamp(a.createdAt || a.timestampIst);
    const tb = parseIstOrIsoTimestamp(b.createdAt || b.timestampIst);
    return criteria.sort === 'oldest' ? ta - tb : tb - ta;
  });
}

export function getRelatedModuleRoute(log: ActivityLogEntry): string | null {
  const rt = (log.resourceType ?? '').toLowerCase();
  const label = log.resourceLabel ?? '';
  if (rt === 'order' || /#?VDY-\d+/i.test(label)) {
    const match = label.match(/(VDY-\d+)/i);
    return `/orders${match ? `?q=${encodeURIComponent(match[1])}` : ''}`;
  }
  if (rt === 'product' || rt === 'inventory') return '/products';
  if (rt === 'return') return '/returns';
  if (rt === 'review') return '/reviews';
  if (rt === 'shipping') return '/shipping';
  if (rt === 'staff' || rt === 'admin_staff' || rt === 'admin_account') return '/staff';
  if (rt === 'settings') return '/settings';
  return null;
}
