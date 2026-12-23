import {
  DEV_CUSTOMER_OVERVIEW_FIXTURE,
  DEV_CUSTOMER_PROFILE_FIXTURE,
} from '@/data/accountDevFixtures';
import { ApiClientError, apiClient } from '@/lib/apiClient';
import { isCustomerQaFixtureModeEnabled } from '@/lib/qaFixtureMode';
import type {
  AccountDataResult,
  BackendCustomerOverviewResponse,
  CustomerAccountOverview,
  CustomerProfile,
  UpdateCustomerProfilePayload,
} from '@/types/account';

function isBackendOverviewShape(
  payload: unknown
): payload is BackendCustomerOverviewResponse {
  return (
    typeof payload === 'object' &&
    payload !== null &&
    'ordersSummary' in payload &&
    typeof (payload as BackendCustomerOverviewResponse).ordersSummary === 'object'
  );
}

export function normalizeCustomerOverview(
  payload: BackendCustomerOverviewResponse | CustomerAccountOverview
): CustomerAccountOverview {
  if (!isBackendOverviewShape(payload)) {
    return payload;
  }

  const completed = payload.ordersSummary.deliveredOrders ?? 0;
  // Never compute or infer VIP membership client-side; only surface authoritative backend tier if provided.
  const backendVipTier = payload.vipTier ?? 'Not Enrolled';
  return {
    totalOrders: payload.ordersSummary.totalOrders ?? 0,
    completedOrders: completed,
    activeOrders: payload.ordersSummary.activeOrders ?? 0,
    pendingReturns: payload.ordersSummary.cancelledOrReturnedOrders ?? 0,
    vipTier: backendVipTier,
    qualifyingOrdersCount:
      typeof payload.qualifyingOrdersCount === 'number' ? payload.qualifyingOrdersCount : null,
    recentPurchases: [],
    recentOrders: Array.isArray(payload.recentOrders) ? payload.recentOrders : [],
    savedAddressesCount: payload.savedAddressesCount ?? 0,
    defaultAddress: payload.defaultAddress ?? null,
  };
}

export async function fetchCustomerProfile(options: {
  isDevPreview: boolean;
  simulateEmpty?: boolean;
}): Promise<AccountDataResult<CustomerProfile>> {
  if (options.isDevPreview && isCustomerQaFixtureModeEnabled()) {
    return {
      data: { ...DEV_CUSTOMER_PROFILE_FIXTURE },
      source: 'dev_fixture',
    };
  }

  const res = await apiClient.get<CustomerProfile>('/customer/profile', {
    credentials: 'include',
  });
  return { data: res.data, source: 'api' };
}

export async function updateCustomerProfile(
  payload: UpdateCustomerProfilePayload,
  options: { isDevPreview: boolean }
): Promise<AccountDataResult<CustomerProfile>> {
  if (options.isDevPreview && isCustomerQaFixtureModeEnabled()) {
    return {
      data: {
        ...DEV_CUSTOMER_PROFILE_FIXTURE,
        fullName: payload.fullName.trim(),
        mobile: payload.mobile.trim(),
        avatarUrl: payload.avatarUrl ?? null,
      },
      source: 'dev_fixture',
    };
  }

  const res = await apiClient.patch<CustomerProfile>(
    '/customer/profile',
    {
      fullName: payload.fullName.trim(),
      mobile: payload.mobile.trim(),
      avatarUrl: payload.avatarUrl ?? null,
    },
    { credentials: 'include' }
  );
  return { data: res.data, source: 'api' };
}

export async function fetchCustomerAccountOverview(options: {
  isDevPreview: boolean;
  simulateEmpty?: boolean;
}): Promise<AccountDataResult<CustomerAccountOverview>> {
  if (options.isDevPreview && isCustomerQaFixtureModeEnabled()) {
    if (options.simulateEmpty) {
      return {
        data: {
          totalOrders: 0,
          completedOrders: 0,
          activeOrders: 0,
          pendingReturns: 0,
          vipTier: 'Not Enrolled',
          qualifyingOrdersCount: null,
          recentPurchases: [],
        },
        source: 'dev_fixture',
      };
    }
    return {
      data: DEV_CUSTOMER_OVERVIEW_FIXTURE,
      source: 'dev_fixture',
    };
  }

  const res = await apiClient.get<BackendCustomerOverviewResponse | CustomerAccountOverview>(
    '/customer/overview',
    {
      credentials: 'include',
    }
  );
  return { data: normalizeCustomerOverview(res.data), source: 'api' };
}

export function formatAccountServiceError(error: unknown, endpoint: string): string {
  if (error instanceof ApiClientError) {
    if (error.status === 0 || error.code === 'NETWORK_UNREACHABLE' || error.code === 'REQUEST_TIMEOUT') {
      return `Customer API unavailable (${endpoint}). Backend persistence is required before modifying or loading live records.`;
    }
    if (error.status === 401 || error.status === 403) {
      return error.message || 'Authentication required to access your customer account records.';
    }
    return error.message;
  }
  return error instanceof Error ? error.message : 'Unable to reach VIDEYA customer API.';
}
