import type { ApiEnvelope } from '@/types/admin';

const DEFAULT_API_BASE_URL = 'http://localhost:5000/api/v1';

export class AdminApiError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(message: string, status = 0, code = 'NETWORK_ERROR') {
    super(message);
    this.name = 'AdminApiError';
    this.status = status;
    this.code = code;
  }
}

export function getAdminApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL?.trim();
  const base = configured && configured.length > 0 ? configured : DEFAULT_API_BASE_URL;
  return base.replace(/\/+$/, '');
}

/**
 * Isolated development/preview fixture adapter toggle (STRICT OPT-IN ONLY).
 * Production builds ALWAYS return false regardless of query params or localStorage.
 * Normal local development also defaults to live API mode unless VITE_ADMIN_USE_FIXTURES=true is explicitly set.
 */
export function isDevFixtureModeEnabled(): boolean {
  if (!(import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__)) return false;
  const explicit = import.meta.env.VITE_ADMIN_USE_FIXTURES?.trim();
  return explicit === 'true';
}

let adminUnauthorizedHandler: (() => void) | null = null;

/**
 * Registers a callback triggered when any non-login Admin API call receives HTTP 401.
 */
export function setAdminUnauthorizedHandler(handler: (() => void) | null): void {
  adminUnauthorizedHandler = handler;
}

export interface AdminRequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  timeoutMs?: number;
}

async function request<T>(path: string, options: AdminRequestOptions = {}): Promise<ApiEnvelope<T>> {
  const { body, timeoutMs = 4000, headers, ...init } = options;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  const url = `${getAdminApiBaseUrl()}${path.startsWith('/') ? path : `/${path}`}`;

  try {
    const response = await fetch(url, {
      credentials: 'include',
      ...init,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    if (response.status === 204) {
      return { success: true, data: null as T, error: null };
    }

    const ct = response.headers.get('content-type') ?? '';
    if (!ct.includes('application/json')) {
      if (response.status === 401 && !path.startsWith('/admin/auth/login')) {
        adminUnauthorizedHandler?.();
      }
      throw new AdminApiError(`Unexpected content-type (${response.status})`, response.status, 'INVALID_RESPONSE');
    }

    const payload = (await response.json()) as ApiEnvelope<T>;
    if (!response.ok || !payload.success) {
      if (response.status === 401 && !path.startsWith('/admin/auth/login')) {
        adminUnauthorizedHandler?.();
      }
      throw new AdminApiError(
        payload.error?.message ?? `Request failed (${response.status})`,
        response.status,
        payload.error?.code ?? 'API_ERROR'
      );
    }

    return payload;
  } catch (err) {
    if (err instanceof AdminApiError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new AdminApiError('Admin API request timed out', 408, 'REQUEST_TIMEOUT');
    }
    throw new AdminApiError(
      err instanceof Error ? err.message : 'Admin API unreachable',
      0,
      'NETWORK_UNREACHABLE'
    );
  } finally {
    window.clearTimeout(timer);
  }
}

export const adminApiClient = {
  get: <T>(path: string, options?: Omit<AdminRequestOptions, 'method' | 'body'>) =>
    request<T>(path, { ...options, method: 'GET' }),
  post: <T>(path: string, body?: unknown, options?: Omit<AdminRequestOptions, 'method' | 'body'>) =>
    request<T>(path, { ...options, method: 'POST', body }),
  put: <T>(path: string, body?: unknown, options?: Omit<AdminRequestOptions, 'method' | 'body'>) =>
    request<T>(path, { ...options, method: 'PUT', body }),
  patch: <T>(path: string, body?: unknown, options?: Omit<AdminRequestOptions, 'method' | 'body'>) =>
    request<T>(path, { ...options, method: 'PATCH', body }),
  delete: <T>(path: string, options?: Omit<AdminRequestOptions, 'method' | 'body'>) =>
    request<T>(path, { ...options, method: 'DELETE' }),
  /**
   * Fetches raw text/CSV payloads (such as GET /admin/finance/reports/export) with cookies & 401 handling.
   */
  getText: async (path: string, options: Omit<AdminRequestOptions, 'method' | 'body'> = {}): Promise<string> => {
    const { timeoutMs = 8000, headers, ...init } = options;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    const url = `${getAdminApiBaseUrl()}${path.startsWith('/') ? path : `/${path}`}`;
    try {
      const response = await fetch(url, {
        credentials: 'include',
        ...init,
        method: 'GET',
        headers: {
          Accept: 'text/csv, text/plain, application/json',
          ...headers,
        },
        signal: controller.signal,
      });
      if (!response.ok) {
        if (response.status === 401 && !path.startsWith('/admin/auth/login')) {
          adminUnauthorizedHandler?.();
        }
        const ct = response.headers.get('content-type') ?? '';
        if (ct.includes('application/json')) {
          const payload = (await response.json()) as ApiEnvelope<unknown>;
          throw new AdminApiError(
            payload.error?.message ?? `Export failed (${response.status})`,
            response.status,
            payload.error?.code ?? 'API_ERROR'
          );
        }
        throw new AdminApiError(`Export failed (${response.status})`, response.status, 'API_ERROR');
      }
      return await response.text();
    } catch (err) {
      if (err instanceof AdminApiError) throw err;
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw new AdminApiError('Admin API export timed out', 408, 'REQUEST_TIMEOUT');
      }
      throw new AdminApiError(
        err instanceof Error ? err.message : 'Admin API unreachable',
        0,
        'NETWORK_UNREACHABLE'
      );
    } finally {
      window.clearTimeout(timer);
    }
  },
};
