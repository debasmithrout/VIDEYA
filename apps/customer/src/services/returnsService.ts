import {
  DEV_CUSTOMER_RETURNS_FIXTURE,
  DEV_ORDER_RETURN_ELIGIBILITY_BY_ID,
} from '@/data/returnsDevFixtures';
import { ApiClientError, apiClient } from '@/lib/apiClient';
import {
  type CreateCustomerReturnInput,
  type OrderReturnEligibilityDto,
  type ReturnRequestRecord,
  canCancelCustomerReturn,
  isBackendExchangeSizeSupported,
} from '@/types/returns';

export interface ReturnsServiceOptions {
  isDevPreview?: boolean;
  simulateEmpty?: boolean;
}

export interface CustomerReturnDataResult<T> {
  data: T;
  source: 'api' | 'dev_fixture';
}

const TRANSIENT_RETRY_STATUSES = new Set([0, 408, 502, 503, 504]);

// In-memory dev preview store active ONLY when explicitly in Dev/Preview Demo mode
let devReturnsSessionStore: ReturnRequestRecord[] | null = null;

function getDevReturnsStore(): ReturnRequestRecord[] {
  if (!(import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__)) return [];
  if (!devReturnsSessionStore) {
    devReturnsSessionStore = DEV_CUSTOMER_RETURNS_FIXTURE.map((r) => ({
      ...r,
      items: r.items.map((it) => ({ ...it })),
      timeline: r.timeline.map((ev) => ({ ...ev })),
    }));
  }
  return devReturnsSessionStore;
}

export function resetDevCustomerReturnsForTests(): void {
  devReturnsSessionStore = null;
}

export function generateReturnIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `ret-${crypto.randomUUID()}`;
  }
  const rand = Math.random().toString(36).slice(2, 10);
  return `ret-${Date.now()}-${rand}`;
}

export function validateReturnEvidenceUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return 'Evidence URL cannot be empty.';
  if (trimmed.length > 500) return 'Evidence URL must not exceed 500 characters.';

  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//')) {
      return 'Protocol-relative URLs (//...) are not allowed for evidenceUrls.';
    }
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return `Unsupported URL scheme "${parsed.protocol}". Use https://, http://, or a relative "/" path.`;
    }
    return null;
  } catch {
    return 'Enter a valid http(s):// URL or site-relative "/" path for evidence.';
  }
}

export function validateCustomerReturnDraft(
  draft: CreateCustomerReturnInput,
  eligibility?: OrderReturnEligibilityDto | null
): string | null {
  if (!draft.orderId.trim()) {
    return 'Order reference is required.';
  }

  const trimmedNote = draft.customerNote.trim();
  if (trimmedNote.length < 3 || trimmedNote.length > 1000) {
    return 'Customer note must be between 3 and 1000 characters.';
  }

  if (!Array.isArray(draft.items) || draft.items.length === 0) {
    return 'Select at least one eligible item to include in your return or exchange request.';
  }

  for (const reqItem of draft.items) {
    if (!Number.isInteger(reqItem.quantity) || reqItem.quantity <= 0) {
      return 'Requested return quantity must be a whole number of at least 1.';
    }

    if (eligibility) {
      const match = eligibility.items.find((it) => it.orderItemId === reqItem.orderItemId);
      if (!match) {
        return `Selected order item "${reqItem.orderItemId}" does not match order eligibility data.`;
      }
      if (!match.eligible || match.remainingEligibleQty <= 0) {
        return match.ineligibleReason || `"${match.title}" is not eligible for return.`;
      }
      if (reqItem.quantity > match.remainingEligibleQty) {
        return `Requested quantity (${reqItem.quantity}) for "${match.title}" exceeds remaining eligible quantity (${match.remainingEligibleQty}).`;
      }
    }

    if (draft.requestType === 'exchange') {
      if (!reqItem.requestedExchangeSize) {
        return 'Select a requested exchange size for each exchange item.';
      }
      if (!isBackendExchangeSizeSupported(reqItem.requestedExchangeSize)) {
        return `Requested exchange size "${reqItem.requestedExchangeSize}" is not supported by the current backend SizeEnum.`;
      }
    }
  }

  const urls = draft.evidenceUrls ?? [];
  if (urls.length > 6) {
    return 'Maximum 6 evidence URLs are allowed per return request.';
  }
  for (const url of urls) {
    const urlErr = validateReturnEvidenceUrl(url);
    if (urlErr) return urlErr;
  }

  return null;
}

export function formatCustomerReturnError(
  err: unknown,
  actionLabel = 'return service'
): string {
  if (err instanceof ApiClientError) {
    if (err.status === 401 || err.code === 'SESSION_EXPIRED' || err.code === 'UNAUTHORIZED') {
      return 'Your client session has expired or is unauthenticated. Please sign in again to manage returns.';
    }
    if (err.code === 'RETURN_ORDER_NOT_DELIVERED') {
      return err.message || 'This order is not eligible for a return until backend delivery confirmation.';
    }
    if (err.code === 'ORDER_ALREADY_REFUNDED') {
      return err.message || 'This order has already been fully refunded.';
    }
    if (err.code === 'RETURN_WINDOW_EXPIRED') {
      return err.message || 'The return window for this order has expired.';
    }
    if (err.code === 'NON_RETURNABLE_CATEGORY') {
      return err.message || 'One or more selected items belong to a non-returnable category.';
    }
    if (err.code === 'RETURN_QUANTITY_EXCEEDED') {
      return err.message || 'Requested quantity exceeds the remaining eligible return quantity.';
    }
    if (err.code === 'RETURN_CANCEL_NOT_PERMITTED') {
      return err.message || 'Returns can only be cancelled while status is Requested or Approved.';
    }
    if (err.code === 'VALIDATION_ERROR' || err.status === 400 || err.status === 422) {
      return err.message || 'Please check return details, reason, note length, and required evidence URLs.';
    }
    if (err.code === 'RETURN_POLICY_NOT_CONFIGURED' || err.status === 503) {
      return err.message || 'Returns service is currently unavailable pending store return policy configuration.';
    }
    if (err.status === 0 || err.code === 'NETWORK_UNREACHABLE' || err.code === 'REQUEST_TIMEOUT') {
      return `Unable to reach ${actionLabel}. Please verify backend connectivity and retry.`;
    }
    return err.message || `Unexpected error from ${actionLabel}.`;
  }
  return err instanceof Error ? err.message : `Unable to complete ${actionLabel} request.`;
}

export async function getOrderReturnEligibility(
  orderId: string,
  options: ReturnsServiceOptions = {}
): Promise<CustomerReturnDataResult<OrderReturnEligibilityDto>> {
  if (options.isDevPreview && (import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__)) {
    const match = DEV_ORDER_RETURN_ELIGIBILITY_BY_ID[orderId];
    if (match) {
      return { data: match, source: 'dev_fixture' };
    }
    return {
      data: {
        orderId,
        orderNumber: orderId,
        orderStatus: 'unknown',
        eligible: false,
        ineligibleReason: 'No return eligibility data available in this preview fixture.',
        returnWindowExpiresAtIst: null,
        items: [],
      },
      source: 'dev_fixture',
    };
  }

  const res = await apiClient.get<OrderReturnEligibilityDto>(
    `/customer/orders/${encodeURIComponent(orderId)}/return-eligibility`,
    { credentials: 'include' }
  );
  return { data: res.data, source: 'api' };
}

export async function listCustomerReturns(
  options: ReturnsServiceOptions = {}
): Promise<CustomerReturnDataResult<ReturnRequestRecord[]>> {
  if (options.isDevPreview && (import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__)) {
    return {
      data: options.simulateEmpty ? [] : getDevReturnsStore(),
      source: 'dev_fixture',
    };
  }

  const res = await apiClient.get<{ items: ReturnRequestRecord[] }>('/customer/returns', {
    credentials: 'include',
  });
  const items = res.data?.items;
  if (!Array.isArray(items)) {
    throw new ApiClientError('Malformed returns list received from backend.', 502, 'INVALID_RESPONSE');
  }
  return { data: items, source: 'api' };
}

export async function getCustomerReturnDetail(
  returnId: string,
  options: ReturnsServiceOptions = {}
): Promise<CustomerReturnDataResult<ReturnRequestRecord>> {
  if (options.isDevPreview && (import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__)) {
    const found = getDevReturnsStore().find((r) => r.id === returnId || r.returnNumber === returnId);
    if (!found) {
      throw new ApiClientError(`Return request "${returnId}" was not found.`, 404, 'NOT_FOUND');
    }
    return { data: found, source: 'dev_fixture' };
  }

  const res = await apiClient.get<{ returnRequest: ReturnRequestRecord }>(
    `/customer/returns/${encodeURIComponent(returnId)}`,
    { credentials: 'include' }
  );
  if (!res.data?.returnRequest) {
    throw new ApiClientError('Malformed return detail payload received from backend.', 502, 'INVALID_RESPONSE');
  }
  return { data: res.data.returnRequest, source: 'api' };
}

export async function createCustomerReturn(
  input: CreateCustomerReturnInput,
  options: ReturnsServiceOptions & { retryOnTransientNetworkError?: boolean } = {}
): Promise<{
  returnRequest: ReturnRequestRecord;
  replayed: boolean;
  source: 'api' | 'dev_fixture';
}> {
  const idempotencyKey = input.idempotencyKey?.trim() || generateReturnIdempotencyKey();

  if (options.isDevPreview && (import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__)) {
    const store = getDevReturnsStore();
    const existing = store.find((r) => r.idempotencyKey === idempotencyKey);
    if (existing) {
      return { returnRequest: existing, replayed: true, source: 'dev_fixture' };
    }
    const created: ReturnRequestRecord = {
      id: `ret-dev-${Date.now()}`,
      returnNumber: `RET-DEV-${String(Date.now()).slice(-4)}`,
      orderId: input.orderId,
      orderNumber: input.orderId,
      customerId: 'cust-dev-01',
      customerName: 'Aarav Sharma (Demo)',
      requestType: input.requestType,
      reason: input.reason,
      customerNote: input.customerNote.trim(),
      evidenceUrls: input.evidenceUrls ?? [],
      status: 'Requested',
      rejectionReason: null,
      inspectionNote: null,
      inspectedByAdminId: null,
      restockedAtIst: null,
      idempotencyKey,
      items: input.items.map((it, idx) => ({
        id: `reti-dev-${Date.now()}-${idx}`,
        returnId: `ret-dev-${Date.now()}`,
        orderItemId: it.orderItemId,
        productId: 'prod-vdy-02',
        variantId: 'var-dev',
        sku: 'VDY-DEV-SKU',
        title: `Order Item ${it.orderItemId}`,
        size: 'M',
        colorName: 'Obsidian Black',
        category: 'trousers',
        purchasedQty: it.quantity,
        requestedQty: it.quantity,
        approvedQty: 0,
        receivedQty: 0,
        restockablePassedQty: 0,
        defectClaimPassedQty: 0,
        rejectedDamagedQty: 0,
        conditionGrade: null,
        lineTotalWithTaxPaise: 0,
        taxableAmountPaise: 0,
        cgstPaise: 0,
        sgstPaise: 0,
        igstPaise: 0,
        totalTaxPaise: 0,
        requestedExchangeSize: it.requestedExchangeSize ?? null,
      })),
      timeline: [
        {
          id: `ret-ev-${Date.now()}`,
          timestampIst: new Date().toISOString(),
          status: 'Requested',
          actorType: 'customer',
          actorId: 'cust-dev-01',
          actorName: 'Aarav Sharma (Demo)',
          note: `Demo Preview return requested (${input.reason}): ${input.customerNote.trim()}`,
        },
      ],
      pickup: null,
      refund: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    store.unshift(created);
    return { returnRequest: created, replayed: false, source: 'dev_fixture' };
  }

  const requestBody = {
    orderId: input.orderId,
    requestType: input.requestType,
    reason: input.reason,
    customerNote: input.customerNote.trim(),
    ...(input.evidenceUrls && input.evidenceUrls.length > 0
      ? { evidenceUrls: input.evidenceUrls }
      : {}),
    items: input.items,
    idempotencyKey,
  };

  const maxAttempts = options.retryOnTransientNetworkError === false ? 1 : 2;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const res = await apiClient.post<{
        returnRequest: ReturnRequestRecord;
        replayed: boolean;
      }>('/customer/returns', requestBody, {
        credentials: 'include',
        headers: {
          'Idempotency-Key': idempotencyKey,
        },
      });
      return {
        returnRequest: res.data.returnRequest,
        replayed: Boolean(res.data.replayed),
        source: 'api',
      };
    } catch (err) {
      lastError = err;
      const isTransient =
        err instanceof ApiClientError && TRANSIENT_RETRY_STATUSES.has(err.status);
      if (!isTransient || attempt >= maxAttempts) {
        throw err;
      }
      // Retain the exact same idempotencyKey on automatic transient retry
    }
  }

  throw lastError;
}

export async function cancelCustomerReturn(
  returnId: string,
  note?: string,
  options: ReturnsServiceOptions = {}
): Promise<CustomerReturnDataResult<ReturnRequestRecord>> {
  if (options.isDevPreview && (import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__)) {
    const store = getDevReturnsStore();
    const idx = store.findIndex((r) => r.id === returnId);
    if (idx < 0) {
      throw new ApiClientError(`Return request "${returnId}" was not found.`, 404, 'NOT_FOUND');
    }
    if (!canCancelCustomerReturn(store[idx].status)) {
      throw new ApiClientError(
        `Return ${store[idx].returnNumber} cannot be cancelled once in status "${store[idx].status}".`,
        409,
        'RETURN_CANCEL_NOT_PERMITTED'
      );
    }
    const updated: ReturnRequestRecord = {
      ...store[idx],
      status: 'Cancelled',
      timeline: [
        ...store[idx].timeline,
        {
          id: `ret-ev-${Date.now()}`,
          timestampIst: new Date().toISOString(),
          status: 'Cancelled',
          actorType: 'customer',
          actorId: 'cust-dev-01',
          actorName: 'Aarav Sharma (Demo)',
          note: note?.trim() || 'Cancelled by customer',
        },
      ],
    };
    store[idx] = updated;
    return { data: updated, source: 'dev_fixture' };
  }

  const trimmedNote = note?.trim();
  const payload = trimmedNote ? { note: trimmedNote } : {};
  const res = await apiClient.post<{ returnRequest: ReturnRequestRecord }>(
    `/customer/returns/${encodeURIComponent(returnId)}/cancel`,
    payload,
    { credentials: 'include' }
  );
  return { data: res.data.returnRequest, source: 'api' };
}
