import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

/**
 * Generates an opaque, high-entropy CSPRNG bearer/cookie token encoded as base64url.
 */
export function generateOpaqueToken(byteLength = 32): string {
  return randomBytes(byteLength).toString('base64url');
}

/**
 * Generates a cryptographically random 6-digit numeric OTP code (100000-999999).
 */
export function generateNumericOtp(): string {
  return String(randomInt(100_000, 1_000_000));
}

/**
 * Computes a deterministic keyed HMAC-SHA256 hex digest.
 * Never store or log raw session tokens or OTP codes when hashed values suffice.
 */
export function hashWithSecret(value: string, secret: string): string {
  return createHmac('sha256', secret).update(value, 'utf8').digest('hex');
}

/**
 * Compares two hex/UTF-8 digests in constant time to prevent timing side-channels.
 */
export function safeEqualDigest(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}
