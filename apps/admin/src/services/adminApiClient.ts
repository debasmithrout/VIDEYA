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
 * Isolated development fixture adapter toggle.
 * Production mode expects live /api/v1/admin/* endpoints backed by JWT auth + Supabase RLS.
 */
export function isDevFixtureModeEnabled(): boolean {
  const explicit = import.meta.env.VITE_ADMIN_USE_FIXTURES?.trim();
  if (explicit === 'false') return false;
  if (explicit === 'true') return true;
  return import.meta.env.DEV;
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
      ...init,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    const ct = response.headers.get('content-type') ?? '';
    if (!ct.includes('application/json')) {
      throw new AdminApiError(`Unexpected content-type (${response.status})`, response.status, 'INVALID_RESPONSE');
    }

    const payload = (await response.json()) as ApiEnvelope<T>;
    if (!response.ok || !payload.success) {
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
  patch: <T>(path: string, body?: unknown, options?: Omit<AdminRequestOptions, 'method' | 'body'>) =>
    request<T>(path, { ...options, method: 'PATCH', body }),
  delete: <T>(path: string, options?: Omit<AdminRequestOptions, 'method' | 'body'>) =>
    request<T>(path, { ...options, method: 'DELETE' }),
};
