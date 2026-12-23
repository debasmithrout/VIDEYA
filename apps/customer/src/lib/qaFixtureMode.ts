/**
 * Strict Production-Safe QA Fixture Isolation Gate (Customer Storefront)
 *
 * Rules:
 * - Production builds ALWAYS compile import.meta.env.DEV === false and __VIDEYA_PREVIEW_DEMO__ === false,
 *   so this helper ALWAYS returns false in production regardless of URL query params (?preview=qa),
 *   localStorage values, or cookies.
 * - Normal local development (without explicit VITE_CUSTOMER_QA_FIXTURES=true) also defaults to false,
 *   ensuring no public demo entry point or fictional customer identity appears by default.
 * - Isolated local QA preview servers must explicitly set VITE_CUSTOMER_QA_FIXTURES=true AND pass
 *   through an approved non-production Vite server or preview build.
 */
export function isCustomerQaFixtureModeEnabled(): boolean {
  if (!(import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__)) {
    return false;
  }
  const explicit = import.meta.env.VITE_CUSTOMER_QA_FIXTURES?.trim();
  return explicit === 'true';
}

/**
 * Checks whether an isolated local QA preview query flag (`?preview=qa`) is active.
 * Always returns false in production builds and whenever VITE_CUSTOMER_QA_FIXTURES !== 'true'.
 */
export function isCustomerQaQueryPreviewActive(search = ''): boolean {
  if (!isCustomerQaFixtureModeEnabled()) {
    return false;
  }
  try {
    const params = new URLSearchParams(search);
    return params.get('preview') === 'qa';
  } catch {
    return false;
  }
}

/**
 * Derives up to 2 uppercase initials from a real customer name without fabricating identities.
 */
export function getCustomerInitials(fullName?: string | null): string {
  const cleaned = (fullName ?? '').trim();
  if (!cleaned) return '';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}
