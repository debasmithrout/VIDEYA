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
          'GET /api/v1/admin/customers is not deployed in this backend release (`e8e67f65`). Customer PII is never fabricated in live mode.',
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
 * Fetches live customer records from GET /api/v1/admin/customers (planned v1.1 contract).
 * Throws AdminApiError on 401/403/404/503 without falling back to dev fixtures.
 */
export async function fetchAdminCustomers(
  params: AdminCustomersQueryParams = {}
): Promise<AdminCustomersListResponse> {
  const sp = new URLSearchParams();
  if (params.search?.trim()) sp.set('search', params.search.trim());
  if (params.accountStatus && params.accountStatus !== 'all') {
    sp.set('status', params.accountStatus);
  }
  if (params.loyaltyTier && params.loyaltyTier !== 'all') {
    sp.set('tier', params.loyaltyTier);
  }
  if (params.sort) sp.set('sort', params.sort);
  if (params.dateFrom) sp.set('start', params.dateFrom);
  if (params.dateTo) sp.set('end', params.dateTo);
  if (typeof params.page === 'number') sp.set('page', String(params.page));
  if (typeof params.limit === 'number') sp.set('limit', String(params.limit));

  const qs = sp.toString();
  const res = await adminApiClient.get<
    AdminCustomer[] | { items: AdminCustomer[]; pagination?: AdminCustomersListResponse['pagination'] }
  >(`/admin/customers${qs ? `?${qs}` : ''}`);

  if (Array.isArray(res.data)) {
    return { items: res.data };
  }
  return {
    items: Array.isArray(res.data?.items) ? res.data.items : [],
    pagination: res.data?.pagination,
  };
}

