import type { CartItem } from '@/context/StorefrontContext';
import { apiClient, ApiClientError } from '@/lib/apiClient';
import type { GarmentSize } from '@/types/catalog';

export const CART_READ_TIMEOUT_MS = 12_000;
export const CART_MUTATION_TIMEOUT_MS = 15_000;
export const CART_SYNC_TIMEOUT_MS = 15_000;

export interface CartRequestTimeoutOptions {
  timeoutMs?: number;
}

export interface GuestCartMergeResult {
  merged: boolean;
  items: CartItem[] | null;
  statusMessage?: string;
}

export function isCartTimeoutError(err: unknown): boolean {
  return err instanceof ApiClientError && (err.status === 408 || err.code === 'REQUEST_TIMEOUT');
}

export function isRecoverableCartNetworkError(err: unknown): boolean {
  if (!(err instanceof ApiClientError)) return false;
  return (
    err.status === 0 ||
    err.status === 401 ||
    isCartTimeoutError(err) ||
    err.status >= 500
  );
}

function isAmbiguousCommitError(err: unknown): boolean {
  if (!(err instanceof ApiClientError)) return false;
  if (isCartTimeoutError(err)) return true;
  if (err.status === 0 && err.code !== 'REQUEST_ABORTED') return true;
  return err.status >= 502;
}

function normalizeColorForMatch(colorName?: string): string {
  return (colorName ?? '').trim().toLowerCase();
}

function doesServerItemSatisfyGuestItem(serverItem: CartItem, guestItem: CartItem): boolean {
  if (serverItem.productId !== guestItem.productId || serverItem.size !== guestItem.size) {
    return false;
  }
  if (guestItem.variantId && serverItem.variantId && guestItem.variantId !== serverItem.variantId) {
    return false;
  }
  const guestColor = normalizeColorForMatch(guestItem.colorName);
  const serverColor = normalizeColorForMatch(serverItem.colorName);
  if (guestColor && guestColor !== 'default' && serverColor !== guestColor) {
    return false;
  }
  return serverItem.quantity >= guestItem.quantity;
}

const inFlightReconciliations = new Map<string, Promise<GuestCartMergeResult>>();

interface BackendCartItemShape {
  id?: string;
  productId?: string;
  variantId?: string;
  slug?: string;
  title?: string;
  subtitle?: string;
  size?: GarmentSize;
  availableSizes?: GarmentSize[];
  colorName?: string;
  priceInr?: number;
  sellingUnitInr?: number;
  quantity?: number;
  publicId?: string;
  tone?: CartItem['tone'];
  silhouette?: CartItem['silhouette'];
}

export interface ServerCartEnvelopeData {
  items?: unknown;
}

export function normalizeServerCartItems(rawItems: unknown): CartItem[] | null {
  if (!Array.isArray(rawItems)) return null;
  return rawItems
    .filter((entry): entry is BackendCartItemShape => Boolean(entry && typeof entry === 'object'))
    .map((entry) => ({
      ...(typeof entry.id === 'string' && entry.id.trim().length > 0 ? { id: entry.id.trim() } : {}),
      ...(typeof entry.variantId === 'string' && entry.variantId.trim().length > 0
        ? { variantId: entry.variantId.trim() }
        : {}),
      productId: String(entry.productId ?? ''),
      slug: String(entry.slug ?? ''),
      title: String(entry.title ?? ''),
      subtitle: String(entry.subtitle ?? ''),
      size: (entry.size as GarmentSize) || 'M',
      availableSizes: Array.isArray(entry.availableSizes) ? entry.availableSizes : undefined,
      colorName: String(entry.colorName || 'Default'),
      priceInr:
        typeof entry.priceInr === 'number' && Number.isFinite(entry.priceInr)
          ? entry.priceInr
          : typeof entry.sellingUnitInr === 'number' && Number.isFinite(entry.sellingUnitInr)
            ? entry.sellingUnitInr
            : 0,
      quantity:
        typeof entry.quantity === 'number' && Number.isFinite(entry.quantity)
          ? Math.max(1, Math.floor(entry.quantity))
          : 1,
      publicId: String(entry.publicId ?? ''),
      tone: entry.tone,
      silhouette: entry.silhouette,
    }))
    .filter((i) => i.productId.length > 0);
}

function unwrapCartItems(data: ServerCartEnvelopeData | undefined | null): CartItem[] {
  const items = normalizeServerCartItems(data?.items);
  if (!items) {
    throw new ApiClientError('Server returned an unexpected cart format.', 500, 'INVALID_RESPONSE');
  }
  return items;
}

export async function fetchServerCart(options: CartRequestTimeoutOptions = {}): Promise<CartItem[]> {
  const res = await apiClient.get<ServerCartEnvelopeData>('/cart', {
    credentials: 'include',
    timeoutMs: options.timeoutMs ?? CART_READ_TIMEOUT_MS,
  });
  return unwrapCartItems(res.data);
}

export async function addServerCartItem(
  input: {
    productId: string;
    variantId?: string;
    size: GarmentSize;
    colorName?: string;
    quantity: number;
  },
  options: CartRequestTimeoutOptions = {}
): Promise<CartItem[]> {
  const payload: Record<string, unknown> = {
    productId: input.productId,
    size: input.size,
    quantity: Math.max(1, Math.floor(input.quantity)),
  };
  if (input.variantId && input.variantId.trim().length > 0) {
    payload.variantId = input.variantId.trim();
  }
  if (input.colorName && input.colorName.trim().length > 0 && input.colorName.trim() !== 'Default') {
    payload.colorName = input.colorName.trim();
  }
  const res = await apiClient.post<ServerCartEnvelopeData>('/cart/items', payload, {
    credentials: 'include',
    timeoutMs: options.timeoutMs ?? CART_MUTATION_TIMEOUT_MS,
  });
  return unwrapCartItems(res.data);
}

export async function updateServerCartItemQuantity(
  itemId: string,
  quantity: number,
  options: CartRequestTimeoutOptions = {}
): Promise<CartItem[]> {
  const res = await apiClient.patch<ServerCartEnvelopeData>(
    `/cart/items/${encodeURIComponent(itemId)}`,
    { quantity: Math.max(1, Math.floor(quantity)) },
    { credentials: 'include', timeoutMs: options.timeoutMs ?? CART_MUTATION_TIMEOUT_MS }
  );
  return unwrapCartItems(res.data);
}

export async function removeServerCartItem(
  itemId: string,
  options: CartRequestTimeoutOptions = {}
): Promise<CartItem[]> {
  const res = await apiClient.delete<ServerCartEnvelopeData>(
    `/cart/items/${encodeURIComponent(itemId)}`,
    { credentials: 'include', timeoutMs: options.timeoutMs ?? CART_MUTATION_TIMEOUT_MS }
  );
  return unwrapCartItems(res.data);
}

export async function clearServerCart(options: CartRequestTimeoutOptions = {}): Promise<CartItem[]> {
  const res = await apiClient.delete<ServerCartEnvelopeData>('/cart', {
    credentials: 'include',
    timeoutMs: options.timeoutMs ?? CART_MUTATION_TIMEOUT_MS,
  });
  return unwrapCartItems(res.data);
}

async function recoverGuestMergeAfterAmbiguousError(
  guestItems: CartItem[],
  failedIndex: number,
  postUnattemptedItem: (item: CartItem) => Promise<CartItem[] | null>,
  readTimeoutMs: number,
  requireFinalGet: boolean,
  abortOnValidationError: boolean
): Promise<GuestCartMergeResult> {
  let authoritativeItems: CartItem[];
  try {
    authoritativeItems = await fetchServerCart({ timeoutMs: readTimeoutMs });
  } catch {
    return {
      merged: false,
      items: null,
      statusMessage: 'Cart sync unavailable; local bag preserved cleanly.',
    };
  }

  // Never re-POST the timed-out item itself even if GET /cart does not show it yet,
  // as an additive in-flight POST may still commit on the server and cause duplicates.
  const timedOutItem = guestItems[failedIndex];
  const timedOutCommitted = timedOutItem
    ? authoritativeItems.some((s) => doesServerItemSatisfyGuestItem(s, timedOutItem))
    : true;
  if (!timedOutCommitted) {
    return {
      merged: false,
      items: null,
      statusMessage: 'Cart sync timed out before confirmation; local bag preserved cleanly.',
    };
  }

  const unattemptedMissing = guestItems
    .slice(failedIndex + 1)
    .filter((item) => !authoritativeItems.some((s) => doesServerItemSatisfyGuestItem(s, item)));
  if (unattemptedMissing.length === 0) {
    return { merged: true, items: authoritativeItems };
  }

  return mergeGuestItemsWithRecovery({
    guestItems: unattemptedMissing,
    postLine: postUnattemptedItem,
    readTimeoutMs,
    requireFinalGet,
    abortOnValidationError,
  });
}

export async function recoverCartFromMutationFailure(
  err: unknown,
  fallbackSnapshot: CartItem[],
  readTimeoutMs = CART_READ_TIMEOUT_MS
): Promise<{
  items: CartItem[];
  isServerAuthoritative: boolean;
  recoveredFromTimeout: boolean;
}> {
  if (
    err instanceof ApiClientError &&
    (err.status === 401 || (err.status === 0 && !isCartTimeoutError(err)))
  ) {
    return {
      items: fallbackSnapshot,
      isServerAuthoritative: err.status === 0,
      recoveredFromTimeout: false,
    };
  }

  try {
    const authoritative = await fetchServerCart({ timeoutMs: readTimeoutMs });
    return {
      items: authoritative,
      isServerAuthoritative: true,
      recoveredFromTimeout: isCartTimeoutError(err),
    };
  } catch {
    return {
      items: fallbackSnapshot,
      isServerAuthoritative: false,
      recoveredFromTimeout: false,
    };
  }
}

async function mergeGuestItemsWithRecovery(params: {
  guestItems: CartItem[];
  postLine: (item: CartItem) => Promise<CartItem[] | null>;
  readTimeoutMs: number;
  requireFinalGet: boolean;
  abortOnValidationError: boolean;
}): Promise<GuestCartMergeResult> {
  const { guestItems, postLine, readTimeoutMs, requireFinalGet, abortOnValidationError } = params;
  let partialFailureMsg: string | undefined;
  let lastServerItems: CartItem[] | null = null;

  for (let i = 0; i < guestItems.length; i += 1) {
    const item = guestItems[i]!;
    try {
      const updated = await postLine(item);
      if (updated) lastServerItems = updated;
    } catch (err) {
      if (isAmbiguousCommitError(err)) {
        return recoverGuestMergeAfterAmbiguousError(
          guestItems,
          i,
          postLine,
          readTimeoutMs,
          requireFinalGet,
          abortOnValidationError
        );
      }
      if (abortOnValidationError || isRecoverableCartNetworkError(err)) {
        return {
          merged: false,
          items: null,
          statusMessage: 'Cart sync unavailable; local bag preserved cleanly.',
        };
      }
      partialFailureMsg =
        err instanceof Error
          ? err.message
          : 'Some bag items exceeded available stock and were reconciled with the server.';
    }
  }

  if (requireFinalGet || !lastServerItems || partialFailureMsg) {
    try {
      const items = await fetchServerCart({ timeoutMs: readTimeoutMs });
      return {
        merged: true,
        items,
        ...(partialFailureMsg ? { statusMessage: partialFailureMsg } : {}),
      };
    } catch {
      return {
        merged: false,
        items: null,
        statusMessage: 'Cart sync unavailable; local bag preserved cleanly.',
      };
    }
  }

  return { merged: true, items: lastServerItems };
}

async function runAuthenticatedCartReconciliation(params: {
  userId: string;
  currentItems: CartItem[];
  prevSyncedUserId: string | null;
  readTimeoutMs: number;
  mutationTimeoutMs: number;
}): Promise<GuestCartMergeResult> {
  const { userId, currentItems, prevSyncedUserId, readTimeoutMs, mutationTimeoutMs } = params;

  if (
    prevSyncedUserId === userId ||
    (prevSyncedUserId !== null && prevSyncedUserId !== userId) ||
    currentItems.length === 0
  ) {
    try {
      const items = await fetchServerCart({ timeoutMs: readTimeoutMs });
      return { merged: true, items };
    } catch {
      return { merged: false, items: null };
    }
  }

  return mergeGuestItemsWithRecovery({
    guestItems: currentItems,
    postLine: (item) =>
      addServerCartItem(
        {
          productId: item.productId,
          variantId: item.variantId,
          size: item.size,
          colorName: item.colorName,
          quantity: item.quantity,
        },
        { timeoutMs: mutationTimeoutMs }
      ),
    readTimeoutMs,
    requireFinalGet: false,
    abortOnValidationError: false,
  });
}

/**
 * Reconciles authenticated customer cart on login or page reload without double-posting
 * previously synced items on refresh, with single-flight per-user deduplication and
 * server-authoritative recovery on 408 timeouts.
 */
export async function reconcileAuthenticatedCart(params: {
  userId: string;
  currentItems: CartItem[];
  prevSyncedUserId: string | null;
  readTimeoutMs?: number;
  mutationTimeoutMs?: number;
}): Promise<GuestCartMergeResult> {
  const existingInFlight = inFlightReconciliations.get(params.userId);
  if (existingInFlight) return existingInFlight;

  const run = runAuthenticatedCartReconciliation({
    userId: params.userId,
    currentItems: params.currentItems,
    prevSyncedUserId: params.prevSyncedUserId,
    readTimeoutMs: params.readTimeoutMs ?? CART_READ_TIMEOUT_MS,
    mutationTimeoutMs: params.mutationTimeoutMs ?? CART_MUTATION_TIMEOUT_MS,
  });

  inFlightReconciliations.set(params.userId, run);
  try {
    return await run;
  } finally {
    inFlightReconciliations.delete(params.userId);
  }
}

/**
 * Reconciles guest localStorage bag lines with authenticated server cart on sign-in.
 * Authoritative v1.0 contract: POST /api/v1/cart/items + GET /api/v1/cart
 * (`/cart/merge` is intentionally excluded from v1.0 scope).
 * Never re-POSTs timed-out items and never discards local guest items on outages.
 */
export async function syncGuestCartOnLogin(
  guestItems: CartItem[],
  options: { readTimeoutMs?: number; syncTimeoutMs?: number } = {}
): Promise<GuestCartMergeResult> {
  const readTimeoutMs = options.readTimeoutMs ?? CART_READ_TIMEOUT_MS;
  const syncTimeoutMs = options.syncTimeoutMs ?? CART_SYNC_TIMEOUT_MS;

  if (guestItems.length === 0) {
    try {
      const items = await fetchServerCart({ timeoutMs: readTimeoutMs });
      return { merged: true, items };
    } catch {
      return { merged: false, items: null };
    }
  }

  return mergeGuestItemsWithRecovery({
    guestItems,
    postLine: async (item) => {
      const res = await apiClient.post<ServerCartEnvelopeData>(
        '/cart/items',
        {
          productId: item.productId,
          size: item.size,
          colorName: item.colorName,
          quantity: item.quantity,
        },
        { credentials: 'include', timeoutMs: syncTimeoutMs }
      );
      return normalizeServerCartItems(res.data?.items);
    },
    readTimeoutMs,
    requireFinalGet: true,
    abortOnValidationError: true,
  });
}
