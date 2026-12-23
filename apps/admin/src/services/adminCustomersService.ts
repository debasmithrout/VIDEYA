import { AdminApiError, adminApiClient } from '@/services/adminApiClient';
import type { AdminCustomer, LoyaltyTier } from '@/types/admin';

export interface AdminCustomersQueryParams {
  search?: string;
  accountStatus?: 'all' | AdminCustomer['accountStatus'];
  loyaltyTier?: 'all' | LoyaltyTier | 'unassigned';
  sort?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  limit?: number;
}

export interface AdminCustomersListResponse {
  items: AdminCustomer[];
  pagination?: {
    page: number;
    limit: number;
    total: number;
    total_pages: number;
  };
}

interface RawBackendCustomer {
  id: string;
  fullName?: string;
  email?: string;
  mobile?: string;
  phone?: string;
  emailVerified?: boolean;
  mobileVerified?: boolean;
  phoneVerified?: boolean;
  status?: string;
  accountStatus?: string;
  createdAt?: string;
  joinedAtIst?: string;
  lastOrderAt?: string | null;
  ordersSummary?: {
    totalOrders?: number;
    deliveredOrders?: number;
    cancelledOrders?: number;
    capturedPaymentsPaise?: number;
  };
  loyalty?: {
    qualifyingOrderCount?: number;
    tier?: string;
  };
}

function normalizeCustomerRow(raw: AdminCustomer | RawBackendCustomer): AdminCustomer {
  const rec = raw as RawBackendCustomer & Partial<AdminCustomer>;
  // Already in normalized AdminCustomer shape (e.g. legacy mock tests)
  if (typeof rec.accountStatus === 'string' && typeof rec.totalOrders === 'number') {
    return raw as AdminCustomer;
  }

  const rawStatus = String(rec.status ?? rec.accountStatus ?? 'active');
  const accountStatus: AdminCustomer['accountStatus'] =
    rawStatus === 'suspended' ? 'restricted' : rawStatus === 'vip' ? 'vip' : 'active';

  const tierRaw = rec.loyalty?.tier;
  const loyaltyTier: LoyaltyTier | undefined =
    tierRaw === 'Regular' || tierRaw === 'Loyal' || tierRaw === 'Elite' || tierRaw === 'VIP'
      ? tierRaw
      : undefined;

  const capturedPaise = rec.ordersSummary?.capturedPaymentsPaise;
  const capturedInr =
    typeof capturedPaise === 'number' ? Number((capturedPaise / 100).toFixed(2)) : undefined;

  const createdRaw = rec.createdAt ?? rec.joinedAtIst ?? '';
  const joinedAtIst = createdRaw
    ? new Date(createdRaw).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
    : '';

  return {
    id: String(rec.id),
    fullName: String(rec.fullName ?? ''),
    email: String(rec.email ?? ''),
    phone: String(rec.mobile ?? rec.phone ?? ''),
    emailVerified: Boolean(rec.emailVerified),
    phoneVerified: Boolean(rec.mobileVerified ?? rec.phoneVerified),
    city: typeof rec.city === 'string' ? rec.city : '',
    accountStatus,
    joinedAtIst,
    lastOrderAtIst:
      typeof rec.lastOrderAt === 'string' && rec.lastOrderAt
        ? new Date(rec.lastOrderAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
        : typeof rec.lastOrderAtIst === 'string'
          ? rec.lastOrderAtIst
          : '',
    totalOrders: rec.ordersSummary?.totalOrders ?? 0,
    deliveredOrdersCount: rec.ordersSummary?.deliveredOrders ?? 0,
    cancelledOrdersCount: rec.ordersSummary?.cancelledOrders ?? 0,
    totalSpentInr: capturedInr ?? null,
    grossSpentInr: capturedInr ?? null,
    netSpentInr: capturedInr ?? null,
    eligibleCompletedOrders: rec.loyalty?.qualifyingOrderCount ?? rec.ordersSummary?.deliveredOrders ?? 0,
    loyaltyTier,
    loyaltyStatus: loyaltyTier ? 'active' : undefined,
    orderNumbers: Array.isArray(rec.orderNumbers) ? rec.orderNumbers : [],
  };
}

function mapSortToBackend(sort?: string): string | undefined {
  if (!sort) return undefined;
  if (
    sort === 'newest' ||
    sort === 'oldest' ||
    sort === 'name' ||
    sort === 'highest_spend' ||
    sort === 'most_orders' ||
    sort === 'latest_purchase'
  ) {
    return sort;
  }
  if (sort === 'alphabetical' || sort === 'name_asc') return 'name';
  if (sort === 'recently_joined') return 'newest';
  if (sort === 'oldest_joined') return 'oldest';
  if (sort === 'latest_order' || sort === 'recent_purchase') return 'latest_purchase';
  return 'newest';
}

export function formatCustomerApiError(error: unknown): {
  code: string;
  status: number;
  message: string;
  isPermissionError: boolean;
  isAuthError: boolean;
} {
  if (error instanceof AdminApiError) {
    if (error.status === 401) {
      return {
        code: error.code,
        status: 401,
        message: 'Admin session expired or unauthenticated. Sign in again to access customer records.',
        isPermissionError: false,
        isAuthError: true,
      };
    }
    if (error.status === 403) {
      return {
        code: error.code,
        status: 403,
        message: error.message || 'Forbidden: your role lacks `customers:read` access for this endpoint.',
        isPermissionError: true,
        isAuthError: false,
      };
    }
    if (error.status === 404 || error.status === 501) {
      return {
        code: 'CUSTOMER_ENDPOINT_UNAVAILABLE',
        status: error.status,
        message:
          'GET /api/v1/admin/customers is not deployed in this backend release. Customer PII is never fabricated in live mode.',
        isPermissionError: false,
        isAuthError: false,
      };
    }
    if (error.status === 503 || error.status === 0 || error.code === 'REQUEST_TIMEOUT') {
      return {
        code: error.code,
        status: error.status,
        message: error.message || 'Customer Intelligence service is temporarily unavailable.',
        isPermissionError: false,
        isAuthError: false,
      };
    }
    return {
      code: error.code,
      status: error.status,
      message: error.message,
      isPermissionError: false,
      isAuthError: false,
    };
  }
  return {
    code: 'UNKNOWN_ERROR',
    status: 0,
    message: error instanceof Error ? error.message : 'Unable to load customer records.',
    isPermissionError: false,
    isAuthError: false,
  };
}

/**
 * Fetches live customer records from GET /api/v1/admin/customers.
 * Normalizes backend DTO fields (`mobile`, `status`, `ordersSummary`, `loyalty`) and `meta` pagination.
 * Throws AdminApiError on 401/403/404/503 without falling back to dev fixtures.
 */
export async function fetchAdminCustomers(
  params: AdminCustomersQueryParams = {}
): Promise<AdminCustomersListResponse> {
  const sp = new URLSearchParams();
  if (params.search?.trim()) sp.set('search', params.search.trim());
  if (params.accountStatus && params.accountStatus !== 'all') {
    if (params.accountStatus === 'active' || params.accountStatus === 'restricted') {
      sp.set('status', params.accountStatus === 'restricted' ? 'suspended' : 'active');
    }
  }
  if (params.loyaltyTier && params.loyaltyTier !== 'all' && params.loyaltyTier !== 'unassigned') {
    sp.set('tier', params.loyaltyTier);
  }
  if (params.dateFrom && /^\d{4}-\d{2}-\d{2}$/.test(params.dateFrom)) {
    sp.set('start', params.dateFrom);
  }
  if (params.dateTo && /^\d{4}-\d{2}-\d{2}$/.test(params.dateTo)) {
    sp.set('end', params.dateTo);
  }
  const backendSort = mapSortToBackend(params.sort);
  if (backendSort) sp.set('sort', backendSort);
  if (typeof params.page === 'number') sp.set('page', String(params.page));
  if (typeof params.limit === 'number') sp.set('limit', String(params.limit));

  const qs = sp.toString();
  const res = await adminApiClient.get<
    | AdminCustomer[]
    | RawBackendCustomer[]
    | {
        items: (AdminCustomer | RawBackendCustomer)[];
        pagination?: AdminCustomersListResponse['pagination'];
      }
  >(`/admin/customers${qs ? `?${qs}` : ''}`);

  const metaPagination = (res as { meta?: AdminCustomersListResponse['pagination'] }).meta;

  if (Array.isArray(res.data)) {
    return {
      items: res.data.map(normalizeCustomerRow),
      pagination: metaPagination,
    };
  }
  return {
    items: Array.isArray(res.data?.items) ? res.data.items.map(normalizeCustomerRow) : [],
    pagination: res.data?.pagination ?? metaPagination,
  };
}
