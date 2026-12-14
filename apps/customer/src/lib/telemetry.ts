/**
 * Privacy-safe client telemetry dispatcher prepared for future VIDEYA analytics integration.
 * Strictly omits personal body measurements, customer PII, and sensitive tokens.
 */

export type StorefrontAnalyticsEvent =
  | {
      name: 'fit_assistant_opened';
      payload: { productId: string; category: string; sizingCategory: string };
    }
  | {
      name: 'fit_questionnaire_started';
      payload: { productId: string; sizingCategory: string };
    }
  | {
      name: 'fit_questionnaire_completed';
      payload: { productId: string; sizingCategory: string; status: 'recommended' | 'insufficient_data' };
    }
  | {
      name: 'fit_recommendation_generated';
      payload: { productId: string; recommendedSize: string | null; confidence?: string };
    }
  | {
      name: 'fit_recommended_size_accepted';
      payload: { productId: string; size: string };
    }
  | {
      name: 'fit_recommended_size_changed';
      payload: { productId: string; recommendedSize: string | null; selectedSize: string };
    }
  | {
      name: 'size_chart_opened';
      payload: { productId: string; sizingCategory: string; source: 'pdp' | 'fit_assistant' };
    }
  | {
      name: 'mobile_nav_tab_clicked';
      payload: { tab: string; path: string };
    }
  | {
      name: 'secondary_nav_opened';
      payload: { source: 'header_menu' | 'mobile_nav' };
    }
  | {
      name: 'secondary_nav_destination_clicked';
      payload: { label: string; to: string };
    }
  | {
      name: 'cart_opened';
      payload: { source: 'header' | 'pdp' | 'drawer'; itemCount: number };
    };

export function trackStorefrontEvent(event: StorefrontAnalyticsEvent): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(
      new CustomEvent('videya:analytics', {
        detail: {
          ...event,
          timestamp: new Date().toISOString(),
        },
      })
    );
  } catch {
    // Non-blocking instrumentation hook
  }
}
