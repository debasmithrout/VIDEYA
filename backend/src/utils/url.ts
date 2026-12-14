import { ValidationError } from './errors.js';

/**
 * Validates media or asset URLs against XSS URI schemes (`javascript:`, `data:`, `vbscript:`).
 * Permits `https://`, `http://`, or site-relative `/` paths when non-empty.
 */
export function assertSafeMediaUrl(url: string | undefined | null, fieldName = 'url'): void {
  if (!url) return;
  const trimmed = url.trim();
  if (trimmed.length === 0) return;

  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//')) {
      throw new ValidationError(`Protocol-relative URL is not permitted for ${fieldName}.`, {
        field: fieldName,
      });
    }
    return;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new ValidationError(`Invalid URL format for ${fieldName}.`, { field: fieldName });
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new ValidationError(
      `Unsupported URL scheme "${parsed.protocol}" for ${fieldName}. Only https://, http://, or relative "/" paths are allowed.`,
      { field: fieldName }
    );
  }
}
