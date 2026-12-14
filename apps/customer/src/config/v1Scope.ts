/**
 * VIDEYA Customer Storefront — v1.0 Scope Configuration
 *
 * Aligns active runtime behavior with locked VIDEYA v1.0 backend scope (Phases 1-6).
 * Deferred v1.1 capabilities remain intact in source and recoverable via `VITE_ENABLE_V1_1_FEATURES=true`.
 */
function readEnvFlag(name: string): boolean {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  return env?.[name] === 'true';
}

const ENABLE_V1_1 = readEnvFlag('VITE_ENABLE_V1_1_FEATURES');

export const V1_CUSTOMER_SCOPE = {
  /** Keep localStorage wishlist active; defer backend /customer/wishlist* DB sync to v1.1 */
  enableWishlistDbSync: ENABLE_V1_1,
  /** Defer customer UGC #READYINVIDEYA Style Gallery (/gallery*) to v1.1 */
  enableStyleGallery: ENABLE_V1_1,
  /** Defer POST /reviews/:reviewId/helpful to v1.1 */
  enableReviewHelpfulVotes: ENABLE_V1_1,
  /** Defer Back-in-Stock email subscription (/notify-me, /customer/stock-alerts) to v1.1 */
  enableBackInStockAlerts: ENABLE_V1_1,
  /** Defer backend-managed /homepage CMS schema fetch to v1.1 (verified local/deals campaign slides stay live) */
  enableHomepageCms: ENABLE_V1_1,
  /** Defer dedicated unauthenticated /shipping/serviceability endpoint; use POST /checkout/quote in v1.0 */
  enableStandalonePincodeServiceability: ENABLE_V1_1,
  /** Defer numeric trouser sizes (28-42) and footwear sizes (6-12); backend v1.0 accepts XXS-XXXL */
  enableNumericSizes: ENABLE_V1_1,
} as const;
