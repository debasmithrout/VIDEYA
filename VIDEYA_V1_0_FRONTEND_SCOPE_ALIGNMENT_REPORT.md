# VIDEYA — v1.0 Frontend Scope Alignment & Staging E2E Readiness Report

**Date:** 2026-12-14  
**Branch:** `feature/fe-stylish-3d-winterwear`  
**Prior Baseline Commit:** `9769660df831f390f791c1026bf794ca3fbfc3e2`  
**Backend Reference Inspected (Read-Only):** `origin/backend` @ `e8e67f65f33635073213a38615daf471bca0a151`  
**Database Reference Inspected (Read-Only):** `origin/database` @ `0f357c0fc96f776bb790ff2b39f2621f52a16cb0`  

---

## 1. Executive Summary

Both **Customer Storefront (`apps/customer`)** and **Admin Portal (`apps/admin`)** have been aligned to the locked **VIDEYA v1.0 scope (Phases 1–6)** without modifying any `backend/**`, `supabase/**`, `integrations/**`, or `database/**` files.

- All 12 deferred **v1.1** modules/endpoints are cleanly disabled by default behind recoverable feature flags (`VITE_ENABLE_V1_1_FEATURES=true` restores them without deleting source code or saved browser `localStorage` data).
- All removed/deferred v1.0 routes (`/cart/merge`, `/products/search/suggest`, `/shipping/serviceability`, `/homepage`, `/customer/wishlist*`, `/gallery*`, `/reviews/:id/helpful`, `/notify-me`, `/customer/stock-alerts`, `/admin/inventory/restock-demand`, `/admin/gallery*`) are prevented from firing during normal v1.0 operation.
- The **Homepage Section Order (1–4)** (`The State of Being Ready` Hero -> `TRY THE LOOK` white 3D Runway Lookbook with drag-to-bag & tap-to-add -> `Winterwear & Live Drops` -> `Sequential Release Windows`) and the category-based local size guide remain 100% operational.

---

## 2. Revised v1.0 Backend Contract Alignments

| Domain | Previous Frontend Behavior | Aligned v1.0 Behavior | Modified File(s) |
| --- | --- | --- | --- |
| **Cart Sync** | Attempted `POST /api/v1/cart/merge`, falling back on `404` to `POST /cart/items` + `GET /cart` | Directly replays guest items via `POST /api/v1/cart/items` + `GET /api/v1/cart`; zero calls to `/cart/merge`; preserves guest items on offline/error | `apps/customer/src/services/cartSyncService.ts` |
| **Predictive Search** | Called deferred `GET /api/v1/products/search/suggest` | Queries `GET /api/v1/products?q=<query>&limit=<limit>`, derives category counts & total matches cleanly, and keeps local fallback when offline | `apps/customer/src/services/catalogService.ts` |
| **Delivery & PIN Verification** | Called deferred `GET /api/v1/shipping/serviceability` | Never calls `/shipping/serviceability`; validates 6-digit Indian PIN format, supports `POST /api/v1/checkout/quote` when authenticated `addressId` + item context is supplied, and directs guests to Checkout without fabricating COD/rates | `apps/customer/src/services/deliveryService.ts`, `apps/customer/src/pages/ProductDetailPage.tsx` |
| **Homepage Campaigns** | Always called `GET /api/v1/homepage` on load | Gated behind `V1_CUSTOMER_SCOPE.enableHomepageCms` (`false` in v1.0); renders verified local slides + `/deals` without 404 requests | `apps/customer/src/components/home/HeroBannerBand.tsx` |

> **Important Schema Alignment Note for Backend (`origin/backend @ e8e67f65`):**  
> `backend/src/modules/catalog/validators.ts` defines `CatalogListQuerySchema` with `.strict()` accepting query key `q` (which transforms to `search`), NOT `search`. Calling `?search=<query>` against `e8e67f65` fails strict Zod validation with HTTP `400`. `apps/customer/src/services/catalogService.ts` sends `?q=<query>` on `GET /api/v1/products` in both `fetchCatalogProducts` and `searchCatalogSuggestions` so strict backend validation succeeds cleanly.

---

## 3. Recoverable Feature Scope Configurations (Deferred v1.1 Items)

Two explicit scope configuration files control deferred v1.1 behavior cleanly:
- Customer: `apps/customer/src/config/v1Scope.ts` (`V1_CUSTOMER_SCOPE`)
- Admin: `apps/admin/src/config/v1Scope.ts` (`V1_ADMIN_SCOPE`)

Setting `VITE_ENABLE_V1_1_FEATURES=true` re-enables all gated UI and API calls for v1.1 without rewriting code.

### Customer Storefront Deferred Items (`V1_CUSTOMER_SCOPE`, all default `false`)
1. `enableWishlistDbSync`: Skips `/customer/wishlist` & `/customer/wishlist/merge` calls in `App.tsx` (`AuthSessionSyncBridge`) and `CustomerWishlistPage.tsx`; `localStorage` wishlist remains 100% functional.
2. `enableStyleGallery`: Hides `<StyleGallerySection />` in `HomePage.tsx` and `LookbookPage.tsx`.
3. `enableReviewHelpfulVotes`: Hides `Helpful?` button & `most_helpful` sort in `ProductReviewsSection.tsx`.
4. `enableBackInStockAlerts`: Replaces notify-me email form in `BackInStockNotifyCard.tsx` with neutral OOS availability notice; skips `/notify-me`.
5. `enableHomepageCms`: Skips `GET /homepage` call in `HeroBannerBand.tsx`.
6. `enableStandalonePincodeServiceability`: Disables `/shipping/serviceability` in `deliveryService.ts`.

### Admin Portal Deferred Items (`V1_ADMIN_SCOPE`, all default `false`)
7. `enableStyleGalleryModeration`: Hides `Style Gallery` moderation tab in `ReviewsPage.tsx`.
8. `enableRestockDemand`: Skips `fetchAdminRestockDemand()` (`/admin/inventory/restock-demand`) and hides Restock Demand panels in `InventoryPage.tsx` and `AnalyticsPage.tsx`.
9. `enableCustomersCrm`: Hides `/customers` from `AdminLayout.tsx` sidebar; `CustomersPage.tsx` shows clean v1.1 deferred view on direct navigation.
10. `enableDiscountsCrud`: Hides `/discounts` from `AdminLayout.tsx` sidebar; `DiscountsPage.tsx` shows clean v1.1 deferred policy view (Customer checkout coupon validation remains active).
11. `enableStaffRoleReassignment`: Replaces existing-staff role `<select>` dropdown in `StaffRolesPage.tsx` with read-only `<StatusBadge />`, keeping `Send Invite` (`POST /admin/staff/invite`) and `Activate/Suspend` (`PATCH /admin/staff/:staffId/status`) active.
12. `enableBrowserSettingsCrud`, `enableHomepageCms`, `enableLookbookCms`: Hides `/homepage-editor` and `/settings` from `AdminLayout.tsx` sidebar; `SettingsPage.tsx` renders read-only policy documentation (GST/PG/returns controlled via env & seed data); `CollectionsDropsPage.tsx` hides the `Editorial Looks` tab while preserving Collections and Drop Scheduler IST.

---

## 4. Verification Results

### Static Typechecks & Production Vite Builds
- **Customer `tsc --noEmit`:** **PASS** (`exit 0`)
- **Customer `vite build`:** **PASS** (`exit 0`, 1684 modules transformed, `dist/index.html` + chunked bundles built cleanly)
- **Admin `tsc --noEmit`:** **PASS** (`exit 0`)
- **Admin `vite build`:** **PASS** (`exit 0`, 1627 modules transformed, built in 29.30s)

### Automated Unit & Component Tests (`esbuild` CJS + `node --test`, `DEV: false`, `__VIDEYA_PREVIEW_DEMO__: false`)
- **Customer Test Suites (`apps/customer/tests/*.test.*` — 13 files):** **PASS — 52/52 tests passed, 0 failed, 0 skipped** (`CUSTOMER_TESTS_EXIT=0`), including new `apps/customer/tests/v1ScopeAlignment.test.tsx`.
- **Admin Test Suites (`apps/admin/tests/*.test.*` — 4 files):** **PASS — 15/15 tests passed, 0 failed, 0 skipped** (`ADMIN_TESTS_EXIT=0`), including new `apps/admin/tests/v1ScopeAlignment.test.tsx`.

### Browser Responsive QA (360px / 375px / 390px / 430px / Tablet / Desktop)
- **BLOCKED:** Live Chromium/Chrome DevTools inspection could not launch (`ENOENT: C:\Users\visha\AppData\Local\Google\Chrome\User Data\DevToolsActivePort` missing). Reported honestly; no browser verification claimed without running Chrome.

---

## 5. Vercel Preview Deployments (Preview ONLY — Production Untouched)

- **Customer Preview (`videya-customer`):**
  - URL: `https://videya-customer-n50n8dl65-videya.vercel.app`
  - Deployment ID: `dpl_3Anok6sX7dmbVweRQpQcYqL7V7DH`
  - Environment: `preview` (`productionUrl: null`) — `READY`
  - Live HTTP Check: `/` (`HTTP 200`), `/collections/all` (`HTTP 200`), `/lookbook` (`HTTP 200`)
- **Admin Preview (`videya-admin`):**
  - URL: `https://videya-admin-48673hmyx-videya.vercel.app`
  - Deployment ID: `dpl_HhPjBpYNTTKud6fercLtuJj1fq2i`
  - Environment: `preview` (`productionUrl: null`) — `READY`
  - Live HTTP Check: `/login` (`HTTP 200`), `/returns` (`HTTP 200`)

---

## 6. Remaining Staging E2E Blockers (Dev & Sadar Owned)

1. **Staging Backend URL:** Configure `VITE_API_BASE_URL` on Vercel Preview / staging frontend builds once Dev's staging backend URL is deployed.
2. **CORS / CSRF Allowlisting:** Include both Preview origins (`https://videya-customer-n50n8dl65-videya.vercel.app` and `https://videya-admin-48673hmyx-videya.vercel.app`, plus stable team preview aliases) in backend CORS & origin allowlists with `credentials: include`.
3. **Catalog Search Query Param Clarification:** Confirm whether backend `GET /api/v1/products` stays `?q=` (as implemented in `e8e67f65`) or adds `search` to `CatalogListQuerySchema` (frontend currently sends `?q=` to satisfy `.strict()`).
4. **Supabase & External Providers (Sadar/Dev):** Staging DB migrations, seed data, Cashfree sandbox keys, Shiprocket sandbox keys, and Cloudinary review upload presets.
