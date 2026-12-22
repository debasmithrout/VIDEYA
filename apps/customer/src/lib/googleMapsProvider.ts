/**
 * Safe, lazy-loaded Google Maps browser provider helper for Customer Saved Addresses.
 *
 * Security & Provider Safety:
 * - Never embeds or logs API keys; only reads an approved domain-restricted browser key
 *   supplied via `VITE_GOOGLE_MAPS_API_KEY`.
 * - Never loads Google Maps scripts automatically on page load — callers invoke
 *   `loadGoogleMapsScript()` strictly after an explicit customer click.
 * - Never simulates maps, autocomplete, reverse geocoding, or fake GPS pins when
 *   provider credentials are absent.
 */

export interface GoogleMapsProviderStatus {
  configured: boolean;
  message: string;
}

let cachedMapsLoadPromise: Promise<void> | null = null;

export function getGoogleMapsBrowserKey(): string | null {
  const key = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim();
  return key && key.length > 0 ? key : null;
}

export function getGoogleMapsProviderStatus(): GoogleMapsProviderStatus {
  if (!getGoogleMapsBrowserKey()) {
    return {
      configured: false,
      message:
        'Google Maps address picker is unavailable because no approved browser key (VITE_GOOGLE_MAPS_API_KEY) is configured for this environment. Manual address entry remains fully supported.',
    };
  }
  return {
    configured: true,
    message:
      'Google Maps browser key detected. Map scripts load only when you explicitly open the location picker.',
  };
}

export function resetGoogleMapsLoaderForTests(): void {
  cachedMapsLoadPromise = null;
}

export function loadGoogleMapsScript(timeoutMs = 10000): Promise<void> {
  const key = getGoogleMapsBrowserKey();
  if (!key) {
    return Promise.reject(
      new Error('Google Maps provider key is not configured for this environment.')
    );
  }
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Google Maps browser loader is unavailable.'));
  }
  const win = window as unknown as { google?: { maps?: unknown } };
  if (win.google?.maps) {
    return Promise.resolve();
  }
  if (cachedMapsLoadPromise) {
    return cachedMapsLoadPromise;
  }

  cachedMapsLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-videya-google-maps="true"]'
    );
    const timer = window.setTimeout(() => {
      cachedMapsLoadPromise = null;
      reject(new Error('Google Maps timed out while loading. Use manual address entry.'));
    }, timeoutMs);

    const finishOk = () => {
      window.clearTimeout(timer);
      resolve();
    };
    const finishErr = (msg: string) => {
      window.clearTimeout(timer);
      cachedMapsLoadPromise = null;
      reject(new Error(msg));
    };

    if (existing) {
      existing.addEventListener('load', finishOk, { once: true });
      existing.addEventListener(
        'error',
        () => finishErr('Unable to load Google Maps script. Verify allowed domain restrictions.'),
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&libraries=places&v=weekly`;
    script.async = true;
    script.defer = true;
    script.dataset.videyaGoogleMaps = 'true';
    script.onload = finishOk;
    script.onerror = () =>
      finishErr('Unable to load Google Maps script. Verify allowed domain restrictions.');
    document.head.appendChild(script);
  });

  return cachedMapsLoadPromise;
}
