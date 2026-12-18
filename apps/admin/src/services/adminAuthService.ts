import { AdminApiError, adminApiClient } from '@/services/adminApiClient';
import type {
  AdminLoginPayload,
  AdminRecoveryRequestPayload,
  AdminRecoveryResetPayload,
  AdminSessionPayload,
} from '@/types/auth';

export function getCustomerLoginUrl(): string | null {
  const configured = import.meta.env.VITE_CUSTOMER_APP_URL?.trim();
  if (configured && configured.length > 0) {
    const clean = configured.replace(/\/+$/, '');
    return clean.endsWith('/login') ? clean : `${clean}/login`;
  }
  return import.meta.env.DEV ? 'http://localhost:5173/login' : null;
}

export function formatAdminAuthError(error: unknown, endpointLabel: string): string {
  if (error instanceof AdminApiError) {
    if (error.status === 0 || error.code === 'NETWORK_UNREACHABLE' || error.code === 'REQUEST_TIMEOUT') {
      return `Admin authentication backend is currently unreachable (${endpointLabel}). Start or deploy the VIDEYA Admin Auth API to verify staff credentials.`;
    }
    if (error.status === 401) {
      return error.message || 'Invalid Admin ID/email or password.';
    }
    if (error.status === 403) {
      return error.message || 'Forbidden: this account is not authorized for VIDEYA Admin operations.';
    }
    if (error.status === 422 || error.status === 400) {
      return error.message || 'Invalid input format. Check your Admin credentials and try again.';
    }
    if (error.status === 423) {
      return error.message || 'Admin account is locked. Contact the Store Owner for unlock approval.';
    }
    if (error.status === 429) {
      if (error.retryAfterSeconds && error.retryAfterSeconds > 0) {
        if (error.message) {
          return error.message.includes(String(error.retryAfterSeconds))
            ? error.message
            : `${error.message} (Retry after ${error.retryAfterSeconds}s.)`;
        }
        return `Too many failed login attempts. Please wait ${error.retryAfterSeconds}s and try again.`;
      }
      return error.message || 'Too many failed login attempts. Try again later or contact the Owner.';
    }
    if (error.status >= 500) {
      return error.message || `Admin authentication service error (HTTP ${error.status}).`;
    }
    return error.message;
  }
  return error instanceof Error ? error.message : 'Unable to reach Admin authentication service.';
}

export async function loginAdmin(payload: AdminLoginPayload): Promise<AdminSessionPayload> {
  const res = await adminApiClient.post<AdminSessionPayload>(
    '/admin/auth/login',
    {
      identifier: payload.identifier.trim(),
      password: payload.password,
    },
    { credentials: 'include' }
  );
  return res.data;
}

export async function fetchAdminSession(): Promise<AdminSessionPayload | null> {
  try {
    const res = await adminApiClient.get<AdminSessionPayload>('/admin/auth/session', {
      credentials: 'include',
      timeoutMs: 2000,
    });
    return res.data;
  } catch (err) {
    if (err instanceof AdminApiError && err.status === 401) {
      return null;
    }
    throw err;
  }
}

export async function logoutAdmin(): Promise<void> {
  await adminApiClient.post<null>('/admin/auth/logout', {}, { credentials: 'include' });
}

export async function requestAdminRecovery(
  payload: AdminRecoveryRequestPayload
): Promise<{ message: string }> {
  const res = await adminApiClient.post<{ message: string }>('/admin/auth/recover', {
    identifier: payload.identifier.trim(),
  });
  return res.data;
}

export async function resetAdminPassword(
  payload: AdminRecoveryResetPayload
): Promise<{ message: string }> {
  const res = await adminApiClient.post<{ message: string }>('/admin/auth/reset-password', {
    identifier: payload.identifier.trim(),
    recoveryToken: payload.recoveryToken.trim(),
    newPassword: payload.newPassword,
  });
  return res.data;
}
