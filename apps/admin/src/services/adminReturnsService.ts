import {
  DEV_ADMIN_RETURNS_FIXTURES,
  DEV_ORDER_PAYMENT_METHODS_BY_ID,
} from '@/fixtures/returnsFixtures';
import {
  AdminApiError,
  adminApiClient,
  isDevFixtureModeEnabled,
} from '@/services/adminApiClient';
import {
  type AdminOrderPaymentMethod,
  type AdminReturnDetailRecord,
  type AdminReturnSummaryDto,
  type AdminReturnsListQuery,
  type AdminReturnsPaginationMeta,
  type ApproveAdminReturnPayload,
  type InspectAdminReturnPayload,
  type PickupAdminReturnPayload,
  RESTOCK_ELIGIBLE_CONDITION_GRADES,
  type ReceiveAdminReturnPayload,
} from '@/types/returns';

export type AdminReturnsDevScenario = 'default' | 'empty' | 'api_offline';

export interface AdminReturnsServiceOptions {
  devScenario?: AdminReturnsDevScenario;
}

export interface AdminReturnsListResult {
  items: AdminReturnSummaryDto[];
  pagination: AdminReturnsPaginationMeta;
  source: 'api' | 'dev_fixture';
}

// Isolated in-memory working store for Dev/Preview demo mode only
let devAdminReturnsStore: AdminReturnDetailRecord[] | null = null;

function getDevAdminReturnsStore(): AdminReturnDetailRecord[] {
  if (!(import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) || !isDevFixtureModeEnabled()) {
    return [];
  }
  if (!devAdminReturnsStore) {
    devAdminReturnsStore = DEV_ADMIN_RETURNS_FIXTURES.map((r) => ({
      ...r,
      items: r.items.map((it) => ({ ...it })),
      timeline: r.timeline.map((ev) => ({ ...ev })),
      pickup: r.pickup ? { ...r.pickup } : null,
      refund: r.refund ? { ...r.refund } : null,
    }));
  }
  return devAdminReturnsStore;
}

export function resetDevAdminReturnsForTests(): void {
  devAdminReturnsStore = null;
}

export function formatPaiseInr(paise: number): string {
  const rupees = Number((paise / 100).toFixed(2));
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: paise % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(rupees);
}

export function formatRupeesInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(amount);
}

export function validateAdminDatePair(start?: string, end?: string): string | null {
  const s = start?.trim() ?? '';
  const e = end?.trim() ?? '';
  if ((s && !e) || (!s && e)) {
    return 'Both start and end dates are required when filtering by IST date range.';
  }
  if (s && e && s > e) {
    return 'Start date cannot be later than End date.';
  }
  return null;
}

export function validateAdminReceiveQuantities(
  detail: AdminReturnDetailRecord,
  receivedItems: Array<{ returnItemId: string; receivedQty: number }>
): string | null {
  if (!Array.isArray(receivedItems) || receivedItems.length === 0) {
    return 'Enter explicitly counted received quantities for each return item.';
  }
  const seen = new Set<string>();
  for (const entry of receivedItems) {
    if (seen.has(entry.returnItemId)) {
      return `Duplicate item "${entry.returnItemId}" in warehouse receipt form.`;
    }
    seen.add(entry.returnItemId);
    const match = detail.items.find((it) => it.id === entry.returnItemId);
    if (!match) {
      return `Return item "${entry.returnItemId}" does not belong to ${detail.returnNumber}.`;
    }
    const cap = match.approvedQty > 0 ? match.approvedQty : match.requestedQty;
    if (!Number.isInteger(entry.receivedQty) || entry.receivedQty < 0 || entry.receivedQty > cap) {
      return `Received quantity (${entry.receivedQty}) for SKU ${match.sku} must be between 0 and approved quantity (${cap}).`;
    }
  }
  for (const it of detail.items) {
    if (!seen.has(it.id)) {
      return `Received quantity is required for SKU ${it.sku}.`;
    }
  }
  return null;
}

export function validateAdminInspectionPayload(
  detail: AdminReturnDetailRecord,
  payload: InspectAdminReturnPayload
): string | null {
  if (payload.inspectionNote.trim().length < 3) {
    return 'Inspection note must be at least 3 characters.';
  }
  if (!Array.isArray(payload.itemOutcomes) || payload.itemOutcomes.length === 0) {
    return 'At least one item inspection outcome is required.';
  }
  const seen = new Set<string>();
  for (const outcome of payload.itemOutcomes) {
    if (seen.has(outcome.returnItemId)) {
      return `Duplicate inspection entry for item "${outcome.returnItemId}".`;
    }
    seen.add(outcome.returnItemId);
    const item = detail.items.find((it) => it.id === outcome.returnItemId);
    if (!item) {
      return `Return item "${outcome.returnItemId}" does not belong to ${detail.returnNumber}.`;
    }
    const { restockablePassedQty, defectClaimPassedQty, rejectedDamagedQty, conditionGrade } =
      outcome;
    if (
      !Number.isInteger(restockablePassedQty) ||
      !Number.isInteger(defectClaimPassedQty) ||
      !Number.isInteger(rejectedDamagedQty) ||
      restockablePassedQty < 0 ||
      defectClaimPassedQty < 0 ||
      rejectedDamagedQty < 0
    ) {
      return `Inspection counts for SKU ${item.sku} must be non-negative whole integers.`;
    }
    const sum = restockablePassedQty + defectClaimPassedQty + rejectedDamagedQty;
    if (sum !== item.receivedQty) {
      return `QC totals for SKU ${item.sku} must equal receivedQty (${item.receivedQty}). Current sum: ${sum}.`;
    }
    if (
      restockablePassedQty > 0 &&
      !RESTOCK_ELIGIBLE_CONDITION_GRADES.has(conditionGrade)
    ) {
      return `Condition grade "${conditionGrade}" cannot mark units as restockable (requires seal_intact or like_new).`;
    }
  }
  for (const item of detail.items) {
    if (item.receivedQty > 0 && !seen.has(item.id)) {
      return `Inspection outcome is missing for received SKU ${item.sku}.`;
    }
  }
  return null;
}

export function canRestockReturn(detail: AdminReturnDetailRecord): boolean {
  const allowedStatus =
    detail.status === 'Inspection Passed' ||
    detail.status === 'Refund Pending' ||
    detail.status === 'Refunded';
  if (!allowedStatus || detail.restockedAtIst !== null) {
    return false;
  }
  return detail.items.some((it) => it.restockablePassedQty > 0);
}

export function formatAdminReturnError(
  err: unknown,
  actionLabel = 'returns management API'
): string {
  if (err instanceof AdminApiError) {
    if (err.status === 401 || err.code === 'SESSION_EXPIRED' || err.code === 'UNAUTHORIZED') {
      return 'Admin session expired or unauthenticated (401). Please sign in again.';
    }
    if (err.status === 403 || err.code === 'FORBIDDEN_ROLE') {
      return (
        err.message ||
        'Forbidden (403): Your current Admin role lacks permission for this operation.'
      );
    }
    if (err.status === 409) {
      return err.message || 'Conflict (409): Invalid return workflow state or duplicate operation.';
    }
    if (err.status === 400 || err.status === 422 || err.code === 'VALIDATION_ERROR') {
      return err.message || 'Validation failed. Please review submitted quantities and notes.';
    }
    if (err.status === 503) {
      return (
        err.message ||
        'Backend service unavailable (503): Required return policy, shipping, or payment configuration is missing.'
      );
    }
    if (err.status === 0 || err.code === 'REQUEST_TIMEOUT' || err.code === 'NETWORK_UNREACHABLE') {
      return `Unable to reach ${actionLabel}. Verify backend API availability and retry.`;
    }
    return err.message || `Unexpected Admin API error (${err.status}).`;
  }
  return err instanceof Error ? err.message : `Unable to reach ${actionLabel}.`;
}

function toSummaryDto(r: AdminReturnDetailRecord): AdminReturnSummaryDto {
  const estPaise = r.items.reduce(
    (sum, it) => sum + Math.round((it.lineTotalWithTaxPaise * it.requestedQty) / Math.max(1, it.purchasedQty)),
    0
  );
  return {
    id: r.id,
    returnNumber: r.returnNumber,
    orderId: r.orderId,
    orderNumber: r.orderNumber,
    customerId: r.customerId,
    customerName: r.customerName,
    requestType: r.requestType,
    reason: r.reason,
    status: r.status,
    totalRequestedQty: r.items.reduce((s, it) => s + it.requestedQty, 0),
    estimatedRefundInr: Number((estPaise / 100).toFixed(2)),
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

export async function listAdminReturns(
  query: AdminReturnsListQuery = {},
  options: AdminReturnsServiceOptions = {}
): Promise<AdminReturnsListResult> {
  const dateErr = validateAdminDatePair(query.start, query.end);
  if (dateErr) {
    throw new AdminApiError(dateErr, 400, 'VALIDATION_ERROR');
  }

  const page = Math.max(1, query.page ?? 1);
  const limit = Math.min(100, Math.max(1, query.limit ?? 25));

  if ((import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) && isDevFixtureModeEnabled()) {
    if (options.devScenario === 'api_offline') {
      throw new AdminApiError(
        'Simulated Dev Preview API offline state for /api/v1/admin/returns.',
        0,
        'NETWORK_UNREACHABLE'
      );
    }
    if (options.devScenario === 'empty') {
      return {
        items: [],
        pagination: { page, limit, total: 0, total_pages: 0 },
        source: 'dev_fixture',
      };
    }

    const q = (query.search ?? '').trim().toLowerCase();
    const filtered = getDevAdminReturnsStore().filter((r) => {
      if (query.status && r.status !== query.status) return false;
      if (q) {
        const hay = `${r.returnNumber} ${r.orderNumber} ${r.customerName} ${r.items.map((i) => i.title).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const startIdx = (page - 1) * limit;
    const paged = filtered.slice(startIdx, startIdx + limit).map(toSummaryDto);
    return {
      items: paged,
      pagination: {
        page,
        limit,
        total: filtered.length,
        total_pages: Math.ceil(filtered.length / limit),
      },
      source: 'dev_fixture',
    };
  }

  const params = new URLSearchParams();
  if (query.status) params.set('status', query.status);
  if (query.search?.trim()) params.set('search', query.search.trim());
  if (query.start?.trim() && query.end?.trim()) {
    params.set('start', query.start.trim());
    params.set('end', query.end.trim());
  }
  params.set('page', String(page));
  params.set('limit', String(limit));

  const res = (await adminApiClient.get<{ items: AdminReturnSummaryDto[] }>(
    `/admin/returns?${params.toString()}`
  )) as {
    success: boolean;
    data: { items: AdminReturnSummaryDto[] };
    meta?: AdminReturnsPaginationMeta;
  };
  return {
    items: Array.isArray(res.data?.items) ? res.data.items : [],
    pagination: res.meta ?? {
      page,
      limit,
      total: res.data?.items?.length ?? 0,
      total_pages: 1,
    },
    source: 'api',
  };
}

export async function getAdminReturnDetail(
  returnId: string,
  options: AdminReturnsServiceOptions = {}
): Promise<{ returnRequest: AdminReturnDetailRecord; source: 'api' | 'dev_fixture' }> {
  if ((import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) && isDevFixtureModeEnabled()) {
    if (options.devScenario === 'api_offline') {
      throw new AdminApiError('Simulated offline error.', 0, 'NETWORK_UNREACHABLE');
    }
    const found = getDevAdminReturnsStore().find((r) => r.id === returnId);
    if (!found) {
      throw new AdminApiError(`Return request "${returnId}" was not found.`, 404, 'NOT_FOUND');
    }
    return { returnRequest: found, source: 'dev_fixture' };
  }

  const res = await adminApiClient.get<{ returnRequest: AdminReturnDetailRecord }>(
    `/admin/returns/${encodeURIComponent(returnId)}`
  );
  return { returnRequest: res.data.returnRequest, source: 'api' };
}

export async function getAdminOrderPaymentMethod(
  orderId: string
): Promise<AdminOrderPaymentMethod | null> {
  if ((import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) && isDevFixtureModeEnabled()) {
    return DEV_ORDER_PAYMENT_METHODS_BY_ID[orderId] ?? null;
  }

  try {
    const res = await adminApiClient.get<{
      order?: { paymentMethod?: AdminOrderPaymentMethod };
    }>(`/admin/orders/${encodeURIComponent(orderId)}`);
    return res.data?.order?.paymentMethod ?? null;
  } catch {
    return null;
  }
}

export async function approveAdminReturn(
  returnId: string,
  payload: ApproveAdminReturnPayload = {}
): Promise<AdminReturnDetailRecord> {
  if ((import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) && isDevFixtureModeEnabled()) {
    const store = getDevAdminReturnsStore();
    const target = store.find((r) => r.id === returnId);
    if (!target) throw new AdminApiError('Return not found.', 404, 'NOT_FOUND');
    if (target.status !== 'Requested') {
      throw new AdminApiError(`Invalid return transition from "${target.status}" to "Approved".`, 409, 'INVALID_RETURN_TRANSITION');
    }
    target.status = 'Approved';
    target.items = target.items.map((it) => {
      const ov = payload.approvedItems?.find((a) => a.returnItemId === it.id);
      return { ...it, approvedQty: ov ? ov.approvedQty : it.requestedQty };
    });
    target.timeline = [
      ...target.timeline,
      {
        id: `ev-${Date.now()}`,
        timestampIst: new Date().toISOString(),
        status: 'Approved',
        actorType: 'admin',
        actorId: 'adm-dev',
        actorName: 'Dev Preview Admin',
        note: payload.note?.trim() || 'Approved (Dev Preview)',
      },
    ];
    return { ...target };
  }

  const body =
    payload.approvedItems || payload.note?.trim()
      ? {
          ...(payload.approvedItems ? { approvedItems: payload.approvedItems } : {}),
          ...(payload.note?.trim() ? { note: payload.note.trim() } : {}),
        }
      : {};
  const res = await adminApiClient.post<{ returnRequest: AdminReturnDetailRecord }>(
    `/admin/returns/${encodeURIComponent(returnId)}/approve`,
    body
  );
  return res.data.returnRequest;
}

export async function rejectAdminReturn(
  returnId: string,
  reason: string
): Promise<AdminReturnDetailRecord> {
  const cleanReason = reason.trim();
  if (cleanReason.length < 3) {
    throw new AdminApiError('Rejection reason must be at least 3 characters.', 400, 'VALIDATION_ERROR');
  }

  if ((import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) && isDevFixtureModeEnabled()) {
    const store = getDevAdminReturnsStore();
    const target = store.find((r) => r.id === returnId);
    if (!target) throw new AdminApiError('Return not found.', 404, 'NOT_FOUND');
    if (target.status !== 'Requested') {
      throw new AdminApiError(`Invalid return transition from "${target.status}" to "Rejected".`, 409, 'INVALID_RETURN_TRANSITION');
    }
    target.status = 'Rejected';
    target.rejectionReason = cleanReason;
    return { ...target };
  }

  const res = await adminApiClient.post<{ returnRequest: AdminReturnDetailRecord }>(
    `/admin/returns/${encodeURIComponent(returnId)}/reject`,
    { reason: cleanReason }
  );
  return res.data.returnRequest;
}

export async function initiateAdminReturnPickup(
  returnId: string,
  payload: PickupAdminReturnPayload = {}
): Promise<{ returnRequest: AdminReturnDetailRecord; created: boolean }> {
  if ((import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) && isDevFixtureModeEnabled()) {
    throw new AdminApiError(
      'Shiprocket reverse-pickup integration (integrations/shiprocket) is not connected in Dev Preview.',
      503,
      'SHIPPING_CONFIGURATION_UNAVAILABLE'
    );
  }

  const body =
    payload.preferredCourier?.trim() || payload.idempotencyKey?.trim()
      ? {
          ...(payload.preferredCourier?.trim()
            ? { preferredCourier: payload.preferredCourier.trim() }
            : {}),
          ...(payload.idempotencyKey?.trim()
            ? { idempotencyKey: payload.idempotencyKey.trim() }
            : {}),
        }
      : {};
  const res = await adminApiClient.post<{
    returnRequest: AdminReturnDetailRecord;
    created: boolean;
  }>(`/admin/returns/${encodeURIComponent(returnId)}/pickup`, body);
  return res.data;
}

export async function receiveAdminReturn(
  returnId: string,
  detail: AdminReturnDetailRecord,
  payload: ReceiveAdminReturnPayload
): Promise<AdminReturnDetailRecord> {
  const err = validateAdminReceiveQuantities(detail, payload.receivedItems);
  if (err) {
    throw new AdminApiError(err, 400, 'VALIDATION_ERROR');
  }

  if ((import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) && isDevFixtureModeEnabled()) {
    const store = getDevAdminReturnsStore();
    const target = store.find((r) => r.id === returnId);
    if (!target) throw new AdminApiError('Return not found.', 404, 'NOT_FOUND');
    target.status = 'Inspection Pending';
    target.items = target.items.map((it) => {
      const m = payload.receivedItems.find((x) => x.returnItemId === it.id);
      return { ...it, receivedQty: m ? m.receivedQty : it.receivedQty };
    });
    return { ...target };
  }

  const body = {
    receivedItems: payload.receivedItems,
    ...(payload.note?.trim() ? { note: payload.note.trim() } : {}),
  };
  const res = await adminApiClient.post<{ returnRequest: AdminReturnDetailRecord }>(
    `/admin/returns/${encodeURIComponent(returnId)}/receive`,
    body
  );
  return res.data.returnRequest;
}

export async function inspectAdminReturn(
  returnId: string,
  detail: AdminReturnDetailRecord,
  payload: InspectAdminReturnPayload
): Promise<AdminReturnDetailRecord> {
  const err = validateAdminInspectionPayload(detail, payload);
  if (err) {
    throw new AdminApiError(err, 400, 'VALIDATION_ERROR');
  }

  if ((import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) && isDevFixtureModeEnabled()) {
    const store = getDevAdminReturnsStore();
    const target = store.find((r) => r.id === returnId);
    if (!target) throw new AdminApiError('Return not found.', 404, 'NOT_FOUND');
    const totalPassed = payload.itemOutcomes.reduce(
      (sum, o) => sum + o.restockablePassedQty + o.defectClaimPassedQty,
      0
    );
    target.status = totalPassed > 0 ? 'Inspection Passed' : 'Inspection Failed';
    target.inspectionNote = payload.inspectionNote.trim();
    target.items = target.items.map((it) => {
      const m = payload.itemOutcomes.find((o) => o.returnItemId === it.id);
      return m ? { ...it, ...m } : it;
    });
    return { ...target };
  }

  const res = await adminApiClient.post<{ returnRequest: AdminReturnDetailRecord }>(
    `/admin/returns/${encodeURIComponent(returnId)}/inspect`,
    {
      inspectionNote: payload.inspectionNote.trim(),
      itemOutcomes: payload.itemOutcomes,
    }
  );
  return res.data.returnRequest;
}

export async function restockAdminReturn(
  returnId: string
): Promise<{
  returnRequest: AdminReturnDetailRecord;
  restockedUnits: number;
  alreadyRestocked: boolean;
}> {
  if ((import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) && isDevFixtureModeEnabled()) {
    const store = getDevAdminReturnsStore();
    const target = store.find((r) => r.id === returnId);
    if (!target) throw new AdminApiError('Return not found.', 404, 'NOT_FOUND');
    if (target.restockedAtIst !== null) {
      return { returnRequest: target, restockedUnits: 0, alreadyRestocked: true };
    }
    target.restockedAtIst = new Date().toISOString();
    const units = target.items.reduce((s, it) => s + it.restockablePassedQty, 0);
    return { returnRequest: { ...target }, restockedUnits: units, alreadyRestocked: false };
  }

  const res = await adminApiClient.post<{
    returnRequest: AdminReturnDetailRecord;
    restockedUnits: number;
    alreadyRestocked: boolean;
  }>(`/admin/returns/${encodeURIComponent(returnId)}/restock`, {});
  return res.data;
}

export async function processAdminReturnRefund(
  returnId: string
): Promise<AdminReturnDetailRecord> {
  if ((import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) && isDevFixtureModeEnabled()) {
    throw new AdminApiError(
      'Cashfree refund gateway cannot execute in Dev Preview mode; connect backend PG credentials to process real refunds.',
      503,
      'PAYMENT_SERVICE_UNCONFIGURED'
    );
  }

  const res = await adminApiClient.post<{ returnRequest: AdminReturnDetailRecord }>(
    `/admin/returns/${encodeURIComponent(returnId)}/refund`,
    {}
  );
  return res.data.returnRequest;
}

export async function reconcileAdminReturnRefund(
  returnId: string
): Promise<AdminReturnDetailRecord> {
  if ((import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) && isDevFixtureModeEnabled()) {
    throw new AdminApiError(
      'Cashfree refund reconciliation requires live backend PG connectivity.',
      503,
      'PAYMENT_SERVICE_UNCONFIGURED'
    );
  }

  const res = await adminApiClient.post<{ returnRequest: AdminReturnDetailRecord }>(
    `/admin/returns/${encodeURIComponent(returnId)}/refund/reconcile`,
    {}
  );
  return res.data.returnRequest;
}
