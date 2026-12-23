/**
 * VIDEYA Admin Portal — v1.0 Scope Configuration
 *
 * Aligns active Admin UI and API calls with locked VIDEYA v1.0 backend scope (Phases 1-6).
 * Deferred v1.1 modules remain recoverable via `VITE_ENABLE_V1_1_FEATURES=true` without deleting code or fixtures.
 */
function readEnvFlag(name: string): boolean {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  return env?.[name] === 'true';
}

const ENABLE_V1_1 = readEnvFlag('VITE_ENABLE_V1_1_FEATURES');

export const V1_ADMIN_SCOPE = {
  /** Defer Style Gallery Moderation (/admin/gallery*) to v1.1 */
  enableStyleGalleryModeration: ENABLE_V1_1,
  /** Defer Back-in-Stock Restock Demand (/admin/inventory/restock-demand) to v1.1 */
  enableRestockDemand: ENABLE_V1_1,
  /** Admin Customers CRM directory (/customers) — enabled for OWNER with live backend API */
  enableCustomersCrm: true,
  /** Defer VIP & Loyalty Center (/loyalty) to v1.1 */
  enableVipLoyaltyCenter: ENABLE_V1_1,
  /** Defer Admin Discounts/Coupon CRUD (/discounts) to v1.1 */
  enableDiscountsCrud: ENABLE_V1_1,
  /** Defer Admin staff role reassignment in UI to v1.1 (Invite + Activate/Suspend remain enabled) */
  enableStaffRoleReassignment: ENABLE_V1_1,
  /** Defer browser-based Store Settings CRUD (/settings) to v1.1 (env/seed policy note shown instead) */
  enableBrowserSettingsCrud: ENABLE_V1_1,
  /** Defer Homepage CMS Editor (/homepage-editor) to v1.1 */
  enableHomepageCms: ENABLE_V1_1,
  /** Defer Admin Lookbook curation adapter tab in Collections & Drops to v1.1 */
  enableLookbookCms: ENABLE_V1_1,
  /** Defer numeric trouser/footwear sizes (28-42 / 6-12) in variant creation/filtering; v1.0 backend accepts XXS-XXXL */
  enableNumericSizes: ENABLE_V1_1,
} as const;
