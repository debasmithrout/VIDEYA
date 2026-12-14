import type { ApiEnvelope, ApiErrorPayload } from '@/types/catalog';

const DEFAULT_API_BASE_URL = 'http://localhost:5000/api/v1';

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: Record<string, unknown>;

  constructor(
    message: string,
    status = 0,
    code = 'NETWORK_ERROR',
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let unauthorizedHandler: (() => void) | null = null;

/**
 * Registers a callback triggered when an authenticated API request receives HTTP 401.
 * Avoids hard-coding browser redirects inside the transport utility.
 */
export function setCustomerUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export function getApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL?.trim();
  const base = configured && configured.length > 0 ? configured : DEFAULT_API_BASE_URL;
  return base.replace(/\/+$/, '');
}

export interface RequestOptions extends Omit<RequestInit, 'body'> {
  params?: Record<string, string | number | boolean | undefined | null>;
  body?: unknown;
  timeoutMs?: number;
}

function buildUrl(
  path: string,
  params?: Record<string, string | number | boolean | undefined | null>
): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const rawUrl = `${getApiBaseUrl()}${normalizedPath}`;

  if (!params) {
    return rawUrl;
  }

  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      search.set(key, String(value));
    }
  });

  const qs = search.toString();
  return qs ? `${rawUrl}?${qs}` : rawUrl;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<ApiEnvelope<T>> {
  const { params, body, timeoutMs = 8000, headers, signal: externalSignal, ...fetchInit } = options;
  const controller = new AbortController();
  let timedOut = false;
  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const mergedHeaders: HeadersInit = {
    Accept: 'application/json',
    ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...headers,
  };

  try {
    const response = await fetch(buildUrl(path, params), {
      credentials: 'include',
      ...fetchInit,
      headers: mergedHeaders,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    const contentType = response.headers.get('content-type') ?? '';
    const isJson = contentType.includes('application/json');

    if (!isJson) {
      throw new ApiClientError(
        `Unexpected non-JSON response (${response.status})`,
        response.status,
        'INVALID_RESPONSE'
      );
    }

    const payload = (await response.json()) as ApiEnvelope<T>;

    if (!response.ok || !payload.success) {
      if (
        response.status === 401 &&
        !path.startsWith('/auth/login') &&
        !path.startsWith('/admin/auth/login')
      ) {
        unauthorizedHandler?.();
      }
      const err: ApiErrorPayload | null = payload?.error ?? null;
      throw new ApiClientError(
        err?.message ?? `Request failed with status ${response.status}`,
        response.status,
        err?.code ?? 'API_ERROR',
        err?.details
      );
    }

    return payload;
  } catch (error) {
    if (error instanceof ApiClientError) {
      throw error;
    }
    if (error instanceof DOMException && error.name === 'AbortError') {
      if (externalSignal?.aborted && !timedOut) {
        throw new ApiClientError('Request cancelled', 0, 'REQUEST_ABORTED');
      }
      throw new ApiClientError('API request timed out', 408, 'REQUEST_TIMEOUT');
    }
    const message = error instanceof Error ? error.message : 'Network request failed';
    throw new ApiClientError(message, 0, 'NETWORK_UNREACHABLE');
  } finally {
    window.clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

export const apiClient = {
  get: <T>(path: string, options?: Omit<RequestOptions, 'method' | 'body'>) =>
    request<T>(path, { ...options, method: 'GET' }),

  post: <T>(path: string, body?: unknown, options?: Omit<RequestOptions, 'method' | 'body'>) =>
    request<T>(path, { ...options, method: 'POST', body }),

  patch: <T>(path: string, body?: unknown, options?: Omit<RequestOptions, 'method' | 'body'>) =>
    request<T>(path, { ...options, method: 'PATCH', body }),

  delete: <T>(path: string, options?: Omit<RequestOptions, 'method' | 'body'>) =>
    request<T>(path, { ...options, method: 'DELETE' }),
};
