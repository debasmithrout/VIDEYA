import type { ApiEnvelope } from '@/types/admin';

const DEFAULT_API_BASE_URL = 'http://localhost:5000/api/v1';

export class AdminApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly retryAfterSeconds: number | null;

  constructor(
    message: string,
    status = 0,
    code = 'NETWORK_ERROR',
    retryAfterSeconds: number | null = null
  ) {
    super(message);
    this.name = 'AdminApiError';
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/**
 * Parses an HTTP Retry-After header (numeric seconds or HTTP-date) into positive integer seconds.
 */
export function parseRetryAfterSeconds(headerValue: string | null): number | null {
  if (!headerValue) return null;
  const trimmed = headerValue.trim();
  if (!trimmed) return null;

  if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed <= 0) return null;
    return Math.ceil(parsed);
  }

  const targetMs = Date.parse(trimmed);
  if (Number.isNaN(targetMs)) return null;
  const deltaSeconds = Math.ceil((targetMs - Date.now()) / 1000);
  return deltaSeconds > 0 ? deltaSeconds : null;
}

export function isAdminRateLimitError(err: unknown): err is AdminApiError {
  return err instanceof AdminApiError && (err.status === 429 || err.code === 'RATE_LIMITED');
}

export function isAdminTransientSessionError(err: unknown): err is AdminApiError {
  return (
    err instanceof AdminApiError &&
    (err.status === 429 ||
      err.code === 'RATE_LIMITED' ||
      err.status === 408 ||
      err.code === 'REQUEST_TIMEOUT' ||
      err.status >= 500 ||
      err.status === 0 ||
      err.code === 'NETWORK_UNREACHABLE')
  );
}

export function getAdminApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL?.trim();
  const base = configured && configured.length > 0 ? configured : DEFAULT_API_BASE_URL;
  return base.replace(/\/+$/, '');
}

/**
 * Isolated development/preview fixture adapter toggle.
 * Production builds always expect live /api/v1/admin/* endpoints backed by JWT auth + Supabase RLS.
 */
export function isDevFixtureModeEnabled(): boolean {
  if (!(import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__)) return false;
  const explicit = import.meta.env.VITE_ADMIN_USE_FIXTURES?.trim();
  if (explicit === 'false') return false;
  if (explicit === 'true') return true;
  return true;
}

let adminUnauthorizedHandler: (() => void) | null = null;
let adminRateLimitHandler: ((error: AdminApiError) => void) | null = null;

/**
 * Registers a callback triggered when any non-login Admin API call receives HTTP 401.
 */
export function setAdminUnauthorizedHandler(handler: (() => void) | null): void {
  adminUnauthorizedHandler = handler;
}

/**
 * Registers a callback triggered when any non-login/recovery Admin API call receives HTTP 429.
 */
export function setAdminRateLimitHandler(handler: ((error: AdminApiError) => void) | null): void {
  adminRateLimitHandler = handler;
}

function isPublicAdminAuthPath(path: string): boolean {
  return (
    path.startsWith('/admin/auth/login') ||
    path.startsWith('/admin/auth/recover') ||
    path.startsWith('/admin/auth/reset-password')
  );
}

function buildHttpAdminApiError(
  response: Response,
  message: string,
  code: string,
  path: string
): AdminApiError {
  const retryAfterHeader = response.headers.get('retry-after');
  const retryAfterSeconds =
    response.status === 429 || retryAfterHeader !== null
      ? parseRetryAfterSeconds(retryAfterHeader)
      : null;

  if (response.status === 401 && !path.startsWith('/admin/auth/login')) {
    adminUnauthorizedHandler?.();
  }

  const apiError = new AdminApiError(message, response.status, code, retryAfterSeconds);
  if (response.status === 429 && !isPublicAdminAuthPath(path)) {
    adminRateLimitHandler?.(apiError);
  }
  return apiError;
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
      throw buildHttpAdminApiError(
        response,
        `Unexpected content-type (${response.status})`,
        'INVALID_RESPONSE',
        path
      );
    }

    const payload = (await response.json()) as ApiEnvelope<T>;
    if (!response.ok || !payload.success) {
      throw buildHttpAdminApiError(
        response,
        payload.error?.message ?? `Request failed (${response.status})`,
        payload.error?.code ?? 'API_ERROR',
        path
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
        const ct = response.headers.get('content-type') ?? '';
        if (ct.includes('application/json')) {
          const payload = (await response.json()) as ApiEnvelope<unknown>;
          throw buildHttpAdminApiError(
            response,
            payload.error?.message ?? `Export failed (${response.status})`,
            payload.error?.code ?? 'API_ERROR',
            path
          );
        }
        throw buildHttpAdminApiError(
          response,
          `Export failed (${response.status})`,
          'API_ERROR',
          path
        );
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
