import { parseIstOrIsoTimestamp } from '@/components/orders/orderDisplayHelpers';
import type { AdminCustomer, AdminOrder, LoyaltyTier } from '@/types/admin';

export type CustomerSortOption =
  | 'highest_spend'
  | 'most_orders'
  | 'newest_joined'
  | 'latest_order'
  | 'name_asc';

export type CustomerPurchaseCadenceFilter = 'all' | 'zero' | 'one_time' | 'repeat';

export type CustomerGrowthPeriodPreset =
  | 'all_loaded'
  | '7d'
  | '30d'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'custom';

export interface CustomerFilterCriteria {
  query: string;
  accountStatus: 'all' | AdminCustomer['accountStatus'];
  loyaltyTier: 'all' | LoyaltyTier | 'unassigned';
  purchaseCadence: CustomerPurchaseCadenceFilter;
  dateFrom: string;
  dateTo: string;
  sort: CustomerSortOption;
}

export interface CustomerOverviewKpis {
  totalCustomers: number;
  newCustomers: number;
  returningCustomers: number;
  zeroOrderCustomers: number;
  activeCustomers: number;
  restrictedCustomers: number;
  repeatPurchaseRatePercent: number | null;
  vipCustomersCount: number;
  avgCustomerSpendInr: number | null;
  knownSpendCustomerCount: number;
  avgOrdersPerCustomer: number | null;
  totalLoadedOrdersAcrossCustomers: number;
}

export interface CustomerGrowthPoint {
  dateKey: string;
  label: string;
  registrations: number;
  ordersPlaced: number;
  cumulativeCustomers: number;
}

export interface CustomerSegmentBucket {
  id: string;
  label: string;
  count: number;
  percent: number;
  criteriaNote: string;
  color: string;
  filterPatch?: Partial<CustomerFilterCriteria>;
}

/**
 * Masks email addresses in directory tables so full personal contact PII is revealed only inside
 * authorized Customer 360 views (`rohan.s@example.in` -> `r***@example.in`).
 */
export function maskCustomerEmail(email?: string | null): string {
  const clean = (email ?? '').trim();
  if (!clean) return 'Unavailable';
  const atIndex = clean.indexOf('@');
  if (atIndex <= 0) return '***';
  const local = clean.slice(0, atIndex);
  const domain = clean.slice(atIndex + 1);
  return `${local[0]}***@${domain}`;
}

/**
 * Masks phone numbers in directory overviews (`+91 98201 44120` -> `+91 ••••• 4120`).
 */
export function maskCustomerPhone(phone?: string | null): string {
  const clean = (phone ?? '').trim();
  if (!clean) return 'Unavailable';
  const digits = clean.replace(/\D/g, '');
  if (digits.length < 4) return '••••';
  const last4 = digits.slice(-4);
  if (clean.startsWith('+91')) {
    return `+91 ••••• ${last4}`;
  }
  return `•••••• ${last4}`;
}

export function getCustomerInitials(fullName?: string | null): string {
  const parts = (fullName ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'VC';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function getVerificationBadgeInfo(flag?: boolean | null): {
  label: 'Verified' | 'Unverified' | 'Unknown';
  tone: 'success' | 'warning' | 'neutral';
} {
  if (flag === true) return { label: 'Verified', tone: 'success' };
  if (flag === false) return { label: 'Unverified', tone: 'warning' };
  return { label: 'Unknown', tone: 'neutral' };
}

/**
 * Deduplicates customer records strictly by normalized customer ID so aggregated KPIs and segments
 * never double-count duplicate rows from joined responses.
 */
export function deduplicateCustomersById(customers: AdminCustomer[]): AdminCustomer[] {
  const seen = new Map<string, AdminCustomer>();
  for (const c of customers) {
    const key = c.id.trim();
    if (!key || seen.has(key)) continue;
    seen.set(key, c);
  }
  return Array.from(seen.values());
}

export function computeCustomerOverviewKpis(customers: AdminCustomer[]): CustomerOverviewKpis {
  const unique = deduplicateCustomersById(customers);
  const totalCustomers = unique.length;
  const zeroOrderCustomers = unique.filter((c) => c.totalOrders === 0).length;
  const newCustomers = unique.filter((c) => c.totalOrders === 1).length;
  const returningCustomers = unique.filter((c) => c.totalOrders >= 2).length;
  const purchasingCustomers = newCustomers + returningCustomers;

  const activeCustomers = unique.filter((c) => c.accountStatus !== 'restricted').length;
  const restrictedCustomers = unique.filter((c) => c.accountStatus === 'restricted').length;
  const vipCustomersCount = unique.filter(
    (c) => c.loyaltyTier === 'VIP' || c.accountStatus === 'vip'
  ).length;

  const repeatPurchaseRatePercent =
    purchasingCustomers > 0
      ? Number(((returningCustomers / purchasingCustomers) * 100).toFixed(1))
      : null;

  const spendValues = unique
    .map((c) => c.totalSpentInr)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));

  const avgCustomerSpendInr =
    spendValues.length > 0
      ? Math.round(spendValues.reduce((s, v) => s + v, 0) / spendValues.length)
      : null;

  const totalLoadedOrdersAcrossCustomers = unique.reduce(
    (sum, c) => sum + (Number.isFinite(c.totalOrders) ? c.totalOrders : 0),
    0
  );
  const avgOrdersPerCustomer =
    totalCustomers > 0
      ? Number((totalLoadedOrdersAcrossCustomers / totalCustomers).toFixed(1))
      : null;

  return {
    totalCustomers,
    newCustomers,
    returningCustomers,
    zeroOrderCustomers,
    activeCustomers,
    restrictedCustomers,
    repeatPurchaseRatePercent,
    vipCustomersCount,
    avgCustomerSpendInr,
    knownSpendCustomerCount: spendValues.length,
    avgOrdersPerCustomer,
    totalLoadedOrdersAcrossCustomers,
  };
}

function toIstDateKey(tsMs: number): string {
  const d = new Date(tsMs + 330 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

function formatDayShortLabel(dateKey: string): string {
  const parsed = Date.parse(`${dateKey}T00:00:00Z`);
  if (Number.isNaN(parsed)) return dateKey;
  return new Date(parsed).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC',
  });
}

export function resolveCustomerGrowthDateBounds(
  customers: AdminCustomer[],
  orders: AdminOrder[],
  preset: CustomerGrowthPeriodPreset,
  customStart: string,
  customEnd: string
): { startKey: string | null; endKey: string | null; valid: boolean } {
  if (preset === 'custom') {
    if (!customStart || !customEnd || customEnd < customStart) {
      return { startKey: null, endKey: null, valid: false };
    }
    return { startKey: customStart, endKey: customEnd, valid: true };
  }
  if (preset === 'all_loaded') {
    return { startKey: null, endKey: null, valid: true };
  }

  const timestamps = [
    ...customers.map((c) => parseIstOrIsoTimestamp(c.joinedAtIst)),
    ...orders.map((o) => parseIstOrIsoTimestamp(o.orderDateIst)),
  ].filter((t) => t > 0);

  const anchorMs = timestamps.length > 0 ? Math.max(...timestamps) : Date.now();
  const endKey = toIstDateKey(anchorMs);
  const anchorDate = new Date(`${endKey}T00:00:00Z`);

  if (preset === '7d') {
    const start = new Date(anchorDate.getTime() - 6 * 86_400_000);
    return { startKey: start.toISOString().slice(0, 10), endKey, valid: true };
  }
  if (preset === '30d') {
    const start = new Date(anchorDate.getTime() - 29 * 86_400_000);
    return { startKey: start.toISOString().slice(0, 10), endKey, valid: true };
  }
  if (preset === 'this_month') {
    const startKey = `${endKey.slice(0, 7)}-01`;
    return { startKey, endKey, valid: true };
  }
  if (preset === 'last_month') {
    const prevEnd = new Date(Date.UTC(anchorDate.getUTCFullYear(), anchorDate.getUTCMonth(), 0));
    const prevStart = new Date(Date.UTC(prevEnd.getUTCFullYear(), prevEnd.getUTCMonth(), 1));
    return {
      startKey: prevStart.toISOString().slice(0, 10),
      endKey: prevEnd.toISOString().slice(0, 10),
      valid: true,
    };
  }
  // this_year
  return { startKey: `${endKey.slice(0, 4)}-01-01`, endKey, valid: true };
}

/**
 * Builds growth time series strictly from genuine customer registration timestamps (`joinedAtIst`)
 * and loaded order dates (`orderDateIst`). Never invents historical cohort curves.
 */
export function buildCustomerGrowthSeries(
  customers: AdminCustomer[],
  orders: AdminOrder[],
  preset: CustomerGrowthPeriodPreset,
  customStart = '',
  customEnd = ''
): CustomerGrowthPoint[] {
  const uniqueCustomers = deduplicateCustomersById(customers);
  const bounds = resolveCustomerGrowthDateBounds(
    uniqueCustomers,
    orders,
    preset,
    customStart,
    customEnd
  );
  if (!bounds.valid) return [];

  const regByDate = new Map<string, number>();
  const ordersByDate = new Map<string, number>();

  for (const c of uniqueCustomers) {
    const ts = parseIstOrIsoTimestamp(c.joinedAtIst);
    if (ts <= 0) continue;
    const key = toIstDateKey(ts);
    if (bounds.startKey && key < bounds.startKey) continue;
    if (bounds.endKey && key > bounds.endKey) continue;
    regByDate.set(key, (regByDate.get(key) ?? 0) + 1);
  }

  for (const o of orders) {
    const ts = parseIstOrIsoTimestamp(o.orderDateIst);
    if (ts <= 0) continue;
    const key = toIstDateKey(ts);
    if (bounds.startKey && key < bounds.startKey) continue;
    if (bounds.endKey && key > bounds.endKey) continue;
    ordersByDate.set(key, (ordersByDate.get(key) ?? 0) + 1);
  }

  const allKeys = Array.from(new Set([...regByDate.keys(), ...ordersByDate.keys()])).sort();
  let runningTotal = 0;

  // Include registrations prior to the selected window in the cumulative baseline
  if (bounds.startKey) {
    for (const c of uniqueCustomers) {
      const ts = parseIstOrIsoTimestamp(c.joinedAtIst);
      if (ts > 0 && toIstDateKey(ts) < bounds.startKey) {
        runningTotal += 1;
      }
    }
  }

  return allKeys.map((dateKey) => {
    const registrations = regByDate.get(dateKey) ?? 0;
    const ordersPlaced = ordersByDate.get(dateKey) ?? 0;
    runningTotal += registrations;
    return {
      dateKey,
      label: formatDayShortLabel(dateKey),
      registrations,
      ordersPlaced,
      cumulativeCustomers: runningTotal,
    };
  });
}

/**
 * Classifies loaded customers along two separate non-overlapping dimensions (Purchase Cadence
 * and Account Lifecycle Status) so percentages never misrepresent overlapping groups.
 */
export function computeCustomerSegmentation(customers: AdminCustomer[]): {
  purchaseCadence: CustomerSegmentBucket[];
  lifecycleStatus: CustomerSegmentBucket[];
} {
  const unique = deduplicateCustomersById(customers);
  const total = unique.length;
  const pct = (count: number) => (total > 0 ? Number(((count / total) * 100).toFixed(1)) : 0);

  const repeat = unique.filter((c) => c.totalOrders >= 2).length;
  const oneTime = unique.filter((c) => c.totalOrders === 1).length;
  const zero = unique.filter((c) => c.totalOrders === 0).length;

  const activeStd = unique.filter((c) => c.accountStatus === 'active').length;
  const vipAcc = unique.filter((c) => c.accountStatus === 'vip').length;
  const restricted = unique.filter((c) => c.accountStatus === 'restricted').length;

  return {
    purchaseCadence: [
      {
        id: 'repeat',
        label: 'Repeat Purchasers (2+ orders)',
        count: repeat,
        percent: pct(repeat),
        criteriaNote: 'Loaded profiles with 2 or more recorded orders.',
        color: '#0A84FF',
        filterPatch: { purchaseCadence: 'repeat' },
      },
      {
        id: 'one_time',
        label: 'One-Time Purchasers (1 order)',
        count: oneTime,
        percent: pct(oneTime),
        criteriaNote: 'Loaded profiles with exactly 1 recorded order.',
        color: '#16A34A',
        filterPatch: { purchaseCadence: 'one_time' },
      },
      {
        id: 'zero',
        label: 'Registered · Zero Orders (0 orders)',
        count: zero,
        percent: pct(zero),
        criteriaNote: 'Profiles created with no completed or placed orders.',
        color: '#94A3B8',
        filterPatch: { purchaseCadence: 'zero' },
      },
    ],
    lifecycleStatus: [
      {
        id: 'active',
        label: 'Standard Active',
        count: activeStd,
        percent: pct(activeStd),
        criteriaNote: 'accountStatus === "active"',
        color: '#101820',
        filterPatch: { accountStatus: 'active' },
      },
      {
        id: 'vip_status',
        label: 'VIP Account Flag',
        count: vipAcc,
        percent: pct(vipAcc),
        criteriaNote: 'accountStatus === "vip"',
        color: '#D97706',
        filterPatch: { accountStatus: 'vip' },
      },
      {
        id: 'restricted',
        label: 'Restricted Accounts',
        count: restricted,
        percent: pct(restricted),
        criteriaNote: 'accountStatus === "restricted"',
        color: '#DC2626',
        filterPatch: { accountStatus: 'restricted' },
      },
    ],
  };
}

export function filterAndSortCustomers(
  customers: AdminCustomer[],
  criteria: CustomerFilterCriteria
): AdminCustomer[] {
  const unique = deduplicateCustomersById(customers);
  const q = criteria.query.trim().toLowerCase();

  const fromMs = criteria.dateFrom ? Date.parse(`${criteria.dateFrom}T00:00:00Z`) : 0;
  const toMs = criteria.dateTo ? Date.parse(`${criteria.dateTo}T23:59:59Z`) : 0;

  const filtered = unique.filter((c) => {
    if (criteria.accountStatus !== 'all' && c.accountStatus !== criteria.accountStatus) {
      return false;
    }
    if (criteria.loyaltyTier !== 'all') {
      if (criteria.loyaltyTier === 'unassigned') {
        if (c.loyaltyTier != null) return false;
      } else if (c.loyaltyTier !== criteria.loyaltyTier) {
        return false;
      }
    }
    if (criteria.purchaseCadence === 'zero' && c.totalOrders !== 0) return false;
    if (criteria.purchaseCadence === 'one_time' && c.totalOrders !== 1) return false;
    if (criteria.purchaseCadence === 'repeat' && c.totalOrders < 2) return false;

    if (fromMs || toMs) {
      const joinedMs = parseIstOrIsoTimestamp(c.joinedAtIst);
      if (joinedMs <= 0) return false;
      if (fromMs && joinedMs < fromMs) return false;
      if (toMs && joinedMs > toMs) return false;
    }

    if (q) {
      const matches =
        c.fullName.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q);
      if (!matches) return false;
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    switch (criteria.sort) {
      case 'highest_spend':
        return (b.totalSpentInr ?? -1) - (a.totalSpentInr ?? -1);
      case 'most_orders':
        return b.totalOrders - a.totalOrders;
      case 'newest_joined':
        return parseIstOrIsoTimestamp(b.joinedAtIst) - parseIstOrIsoTimestamp(a.joinedAtIst);
      case 'latest_order':
        return parseIstOrIsoTimestamp(b.lastOrderAtIst) - parseIstOrIsoTimestamp(a.lastOrderAtIst);
      case 'name_asc':
        return a.fullName.localeCompare(b.fullName);
      default:
        return 0;
    }
  });
}

/**
 * Matches loaded orders to a customer without guessing cross-identity records when customerId is absent.
 */
export function getOrdersForCustomer(customer: AdminCustomer, orders: AdminOrder[]): AdminOrder[] {
  const orderNums = new Set(customer.orderNumbers);
  return orders
    .filter((o) => o.customerId === customer.id || orderNums.has(o.orderNumber))
    .sort((a, b) => parseIstOrIsoTimestamp(b.orderDateIst) - parseIstOrIsoTimestamp(a.orderDateIst));
}

