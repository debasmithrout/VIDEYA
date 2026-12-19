import { createHash } from 'node:crypto';
import { ValidationError } from '../../utils/errors.js';
import type { AddCartItemInput } from './validators.js';

export const CART_IDEMPOTENCY_TTL_SECONDS = 86_400; // 24 hours
const IDEMPOTENCY_KEY_RE = /^[A-Za-z0-9._:-]{8,128}$/;

/**
 * Validates and trims an optional `Idempotency-Key` header for cart mutations.
 * Returns `undefined` when omitted so existing callers remain backward-compatible.
 */
export function normalizeCartIdempotencyKey(rawHeader: unknown): string | undefined {
  if (rawHeader === undefined || rawHeader === null) return undefined;
  if (typeof rawHeader !== 'string') {
    throw new ValidationError('Idempotency-Key header must be a single string value.');
  }
  const trimmed = rawHeader.trim();
  if (!trimmed) return undefined;
  if (!IDEMPOTENCY_KEY_RE.test(trimmed)) {
    throw new ValidationError(
      'Idempotency-Key must be 8-128 characters matching [A-Za-z0-9._:-].'
    );
  }
  return trimmed;
}

/**
 * Computes a deterministic SHA-256 fingerprint of a normalized cart add mutation.
 * Never includes client-supplied prices or transient timestamps.
 */
export function computeCartAddFingerprint(
  customerId: string,
  input: AddCartItemInput,
  resolvedProductId: string,
  resolvedVariantId: string
): string {
  const canonical = {
    op: 'cart.add_item',
    customerId: customerId.trim(),
    productId: resolvedProductId.trim(),
    variantId: resolvedVariantId.trim(),
    quantity: input.quantity,
  };
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}
