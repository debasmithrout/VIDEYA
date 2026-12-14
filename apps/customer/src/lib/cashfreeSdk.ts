/**
 * Dynamically loads Cashfree Web JS SDK v3 and launches hosted checkout for a backend-issued paymentSessionId.
 * Never trusts client SDK completion alone; callers must always verify settlement via POST /api/v1/checkout/payments/verify.
 */

interface CashfreeCheckoutResult {
  error?: { message?: string };
  redirect?: boolean;
  paymentDetails?: { paymentMessage?: string };
}

interface CashfreeInstance {
  checkout: (options: {
    paymentSessionId: string;
    redirectTarget?: '_self' | '_blank' | '_modal';
    returnUrl?: string;
  }) => Promise<CashfreeCheckoutResult | undefined>;
}

declare global {
  interface Window {
    Cashfree?: (options: { mode: 'sandbox' | 'production' }) => CashfreeInstance;
  }
}

const CASHFREE_SDK_URL = 'https://sdk.cashfree.com/js/v3/cashfree.js';
let sdkLoadPromise: Promise<void> | null = null;

export function getCashfreeMode(): 'sandbox' | 'production' {
  const configured = import.meta.env.VITE_CASHFREE_ENV?.trim().toLowerCase();
  if (configured === 'production') return 'production';
  if (configured === 'sandbox') return 'sandbox';
  return import.meta.env.PROD && !__VIDEYA_PREVIEW_DEMO__ ? 'production' : 'sandbox';
}

export async function loadCashfreeSdk(): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    throw new Error('Cashfree SDK requires a browser environment.');
  }
  if (typeof window.Cashfree === 'function') {
    return;
  }
  if (!sdkLoadPromise) {
    sdkLoadPromise = new Promise<void>((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>(
        `script[src="${CASHFREE_SDK_URL}"]`
      );
      if (existing) {
        existing.addEventListener('load', () => resolve(), { once: true });
        existing.addEventListener(
          'error',
          () => {
            sdkLoadPromise = null;
            reject(new Error('Failed to load Cashfree Web SDK.'));
          },
          { once: true }
        );
        return;
      }

      const script = document.createElement('script');
      script.src = CASHFREE_SDK_URL;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        sdkLoadPromise = null;
        reject(new Error('Failed to load Cashfree Web SDK.'));
      };
      document.head.appendChild(script);
    });
  }
  await sdkLoadPromise;
}

export async function launchCashfreeCheckout(params: {
  paymentSessionId: string;
  returnUrl?: string;
  redirectTarget?: '_modal' | '_self';
}): Promise<CashfreeCheckoutResult> {
  await loadCashfreeSdk();
  if (typeof window.Cashfree !== 'function') {
    throw new Error('Cashfree SDK initialized without Cashfree constructor.');
  }
  const cashfree = window.Cashfree({ mode: getCashfreeMode() });
  const result = await cashfree.checkout({
    paymentSessionId: params.paymentSessionId,
    redirectTarget: params.redirectTarget ?? '_modal',
    ...(params.returnUrl ? { returnUrl: params.returnUrl } : {}),
  });
  return result ?? {};
}
