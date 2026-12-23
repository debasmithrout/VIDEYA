# VIDEYA — PHASE 9.6.1 MERCHANDISING & CAMPAIGN CONTROL CENTER VERIFICATION REPORT

**Module Scope:** Collections & Drop Scheduler (`/collections`), Pre-Order Management (`/pre-orders`), Discounts & Promotions (`/discounts` + `?preview=qa`), Homepage & Campaign Studio (`/homepage-editor` + `?preview=qa`), & Corrected Frontend Master Backlog (`apps/admin/docs/VIDEYA_FRONTEND_MASTER_BACKLOG.md`)
**Repository:** `https://github.com/debasmithrout/VIDEYA.git`
**Branch:** `feature/fe-stylish-3d-winterwear`
**Baseline Commit:** `0a95b6c5c0977120746c34e477c170235f67fd58` (Phase 9.6)
**Authorized Write Scope:** `apps/admin/**` ONLY (`apps/customer/**`, `backend/**`, `supabase/**`, root configs, & untracked `VIDEYA_ADMIN_STAFF_PASSWORD_RBAC_VERIFICATION_REPORT.md` untouched)

---

## 1. Executive Summary
Phase 9.6.1 redesigned VIDEYA Admin's Merchandising & Campaign Control modules in the Light Command Center visual system (`#F5F7FA` canvas, `#FFFFFF` `12px`-radius cards, `#101820` sidebar, `#0A84FF` accent, `#E2E8F0` borders, `#16A34A` / `#D97706` / `#DC2626` semantic indicators) while keeping every `V1_ADMIN_SCOPE` production lock strictly enforced, upgrading Collections/Drops/Pre-Orders mutations to non-optimistic API flows, and completing the comprehensive **Frontend Master Backlog (`61` tracked requirement IDs, Section 57 A–G roadmap, Section 44.20 Demo Removal Tracker, & all `30/30` Section 58 cross-references)**.

---

## 2. Git Verification & Strict Ownership Isolation
- Verified active branch `feature/fe-stylish-3d-winterwear` matching `origin/feature/fe-stylish-3d-winterwear` @ `0a95b6c5c0977120746c34e477c170235f67fd58`.
- Confirmed zero modifications inside `apps/customer/**`, `backend/**`, `supabase/**`, root configuration files, or pre-existing untracked `VIDEYA_ADMIN_STAFF_PASSWORD_RBAC_VERIFICATION_REPORT.md`.
- Kept `testing` and `main` untouched; no deployment executed.

---

## 3. Baseline Audit & Architecture Inspection
- Audited `v1Scope.ts`, `campaignAdminService.ts`, `adminOperationsService.ts`, `AdminStoreContext.tsx`, `AdminLayout.tsx`, `CommercePrimitives.tsx`, `adminFixtures.ts`, `v1ScopeAlignment.test.tsx`, `apps/admin/src/types/admin.ts`, and read-only backend routes in `VIDEYA-testing-worktree/backend/src/modules/admin-collections/routes.ts` & `admin-preorders/routes.ts`.
- Verified actual backend endpoint surface:
  - **Collections & Drops:** `GET /admin/collections`, `GET /admin/collections/:id`, `POST /admin/collections`, `PATCH /admin/collections/:id`, `PUT /admin/collections/:id/products`, `POST /admin/collections/:id/activate`, `POST /admin/collections/:id/archive`, `GET /admin/drops`, `GET /admin/drops/:id`, `POST /admin/drops`, `PATCH /admin/drops/:id`, `POST /admin/drops/:id/evaluate-schedule`.
  - **Pre-Orders:** `GET /admin/pre-orders`, `GET /admin/pre-orders/:id`, `GET /admin/pre-orders/:id/customers`, `POST /admin/pre-orders`, `PATCH /admin/pre-orders/:id`, `POST /admin/pre-orders/:id/activate`, `POST /admin/pre-orders/:id/deactivate`, `POST /admin/pre-orders/:id/reserve`.
  - **Absent in v1.0 Backend:** `/admin/discounts*`, `/admin/homepage*`, `/admin/lookbook*`, `/admin/customers*`, `/admin/settings*`, `/admin/system/health`, `/admin/support*`.

---

## 4. Non-Optimistic Service & Store Upgrade
- `apps/admin/src/services/adminOperationsService.ts`: Added `evaluateAdminDropSchedule(id, atTimeIso)` targeting `POST /admin/drops/:id/evaluate-schedule` alongside ordered `PUT /admin/collections/:id/products` sync in `saveAdminCollection`.
- `apps/admin/src/context/AdminStoreContext.tsx`: Converted `saveCollection`, `toggleCollectionPublished`, `saveDrop`, `savePreOrder`, `setPreOrderStatus`, and `togglePreOrderEnabled` into async non-optimistic Promise methods awaiting backend responses + `refreshLiveModules()` in live mode; added `evaluateDropSchedule` and `loadPreOrderCustomers` (`GET /admin/pre-orders/:id/customers`).

---

## 5. Collections Management Redesign (`/collections`)
- `src/pages/CollectionsDropsPage.tsx` + `src/components/collections/`:
  - `merchandisingHelpers.ts`: `computeCollectionMetrics`, `formatIstWindowLabel`, `isScheduledFutureIst`, `isCollectionWindowClosed`, filtering/sorting helpers.
  - `CollectionKpiCards.tsx`: 6 metrics (`Loaded Collections`, `Published`, `Drafts`, `Scheduled IST`, `Closed / Archived`, `SKU Associations`) with honest `Unavailable` fallback on `503`.
  - `CollectionDirectory.tsx`: Table / Grid toggle, filter chips, search, sort, pagination, and neutral broken/missing banner placeholders.
  - `CollectionDetailDrawer.tsx`: Publication & IST window metadata, ordered product showcase, and confirmation triggers.
  - `CollectionEditorDrawer.tsx` + `CollectionProductSelector.tsx`: Locked slug on edit, unsaved discard warning, duplicate guard, searchable SKU pool, and accessible keyboard/touch Move Up / Move Down product ordering mapped to `PUT /admin/collections/:id/products`.
- Preserves `V1_ADMIN_SCOPE.enableLookbookCms === false` by hiding the Lookbook tab and `+ New Look` controls in v1.0.

---

## 6. Drop Scheduling & Sequential Release Windows (`/collections` -> Drop Scheduler IST)
- `src/components/drops/`:
  - `DropOverview.tsx`: Live / Upcoming / Past release summary metrics.
  - `ReleaseTimeline.tsx`: Chronological IST release sequence exposing explicit `POST /admin/drops/:id/evaluate-schedule` triggering (never auto-publishing from the browser clock).
  - `DropEditorDrawer.tsx`: Explicit IST validation (`endDateIst > launchDateIst`), pre-order link toggle, campaign banner validation, and ordered SKU linking.

---

## 7. Pre-Order Management Redesign (`/pre-orders`)
- `src/pages/PreOrdersPage.tsx` + `src/components/preorders/`:
  - `preOrderHelpers.ts`: All `8` authoritative backend states (`Draft`, `Scheduled`, `Open`, `Sold Out`, `Closed`, `Fulfillment`, `Completed`, `Cancelled`), tone badges, and `computePreOrderMetrics`.
  - `PreOrderKpiCards.tsx`: Explicitly isolates reserved allocation quota from ready warehouse SKU inventory and labels nominal allocation book value (`estimatedReservedBookInr`) as distinct from Cashfree collected cash.
  - `PreOrderDirectory.tsx`: All-8-state filter bar, search, responsive table/cards, and explicit confirmation flows.
  - `PreOrderDetailDrawer.tsx`: Live `GET /admin/pre-orders/:id/customers` reservation viewer applying `maskCustomerEmailForOps` privacy masking.
  - `PreOrderEditorDrawer.tsx`: Capacity guardrails (`maxQuantityLimit`, open/close IST dates, estimated dispatch date, enablement control).

---

## 8. Discounts & Promotions Gate + QA Studio (`/discounts`)
- `src/pages/DiscountsPage.tsx` + `src/components/discounts/` (`DiscountOverview.tsx`, `PromotionDirectory.tsx`, `DiscountEditorDrawer.tsx`):
  - Default `v1.0` and all Production builds render `DiscountsDeferredView` (`VIDEYA V1.1 DEFERRED MODULE`), protecting backend `/api/v1/checkout/coupons/validate` pricing authority.
  - `?preview=qa` activates strictly when `(import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) && isDevFixtureModeEnabled() && usingDevFixtures`. Disabled cleanly in Production bundles.

---

## 9. Homepage & Campaign Studio Gate + QA Workspace (`/homepage-editor`)
- `src/pages/HomepageEditorPage.tsx` + `src/components/homepage/` (`HomepageSectionNavigation.tsx`, `CampaignPreview.tsx`, `CampaignMediaEditor.tsx`, `HomepageContentEditor.tsx`):
  - Default `v1.0` and Production render `HomepageEditorDeferredView`, preserving locked Customer storefront sections `1–4` (`HeroBannerBand` -> `LookbookStudio` -> `DealsPedestalStrip` -> `FlipWindowDeck`) without modifying any `apps/customer/**` file.
  - In `?preview=qa`, offers a 3-column campaign workspace with `Phone`, `Tablet`, `Desktop`, and `Large Screen` simplified preview, media URL/video fallback checks, and `validateCampaignWindow`.

---

## 10. Bundle Optimization & Code-Splitting (`apps/admin/src/App.tsx`)
- Lazy-loaded `LazyCollectionsDropsPage`, `LazyPreOrdersPage`, `LazyDiscountsPage`, and `LazyHomepageEditorPage` under `<Suspense fallback={<ModuleLoadingSkeleton rows={5} />}>`.
- Entry JS gzip reduced cleanly via route-level splitting from baseline `163.57 kB` gzip to `149.12 kB` gzip without removing features.

---

## 11. Remaining Module Inventory & Classification Matrix (Section 33)

| Module / Capability | Exact Status Classification | Implementation / Gate Notes |
|---|---|---|
| **Collections & Product Ordering** | `IMPLEMENTED` / `FIXTURE TESTED` / `AWAITING DEV REPLY` (live DB test pending) | UI & non-optimistic `/admin/collections` + `/products` sync complete; live E2E against running backend pending |
| **Drops & Sequential Release Scheduler** | `IMPLEMENTED` / `FIXTURE TESTED` / `AWAITING DEV REPLY` | `POST /admin/drops/:id/evaluate-schedule` wired; cron behavior owned by backend |
| **Pre-Order Management** | `IMPLEMENTED` / `FIXTURE TESTED` / `AWAITING DEV REPLY` | 8 states, masked `/customers` reservations, inventory/cash isolation complete |
| **Discounts & Promotions** | `DEFERRED` (`V1.1`) / `QA ONLY` (`?preview=qa`) | `V1_ADMIN_SCOPE.enableDiscountsCrud = false`; `?preview=qa` blocked in Production |
| **Homepage Visual Editor** | `DEFERRED` (`V1.1`) / `QA ONLY` (`?preview=qa`) | `V1_ADMIN_SCOPE.enableHomepageCms = false`; Customer homepage locked & untouched |
| **Lookbook CMS** | `DEFERRED` (`V1.1`) / `QA ONLY` | `V1_ADMIN_SCOPE.enableLookbookCms = false` (tab & CTA hidden in v1.0) |
| **Style Gallery Moderation** | `DEFERRED` (`V1.1`) | Existing gated `V1_ADMIN_SCOPE.enableStyleGalleryModeration = false` |
| **Restock Demand Management** | `DEFERRED` (`V1.1`) | Existing gated `V1_ADMIN_SCOPE.enableRestockDemand = false` |
| **Email & Invoice Management** | `AWAITING DEV REPLY` (`Backend-dependent / Partial`) | Backend checkout/orders compute GST invoices; Admin email template CMS is not implemented & Resend/SMTP is `503 NOTIFICATIONS_NOT_CONFIGURED` locally |
| **Customer Support Management** | `DEFERRED` / `Not Implemented` | No `support_tickets` schema or `/admin/support` routes exist in v1.0 |

---

## 12. Corrected Master Backlog Compliance (`VIDEYA_FRONTEND_MASTER_BACKLOG.md`)
- Removed inaccurate `"Phase 9.6.1 = integration hardening and combined testing merge"`.
- Established Section 57 **Stage A–G** roadmap keeping `testing`/`main` merge unexecuted and blocked on explicit approval.
- Tracked **61 distinct IDs**: `DEMO-001..005`, `AUTH-001..005`, `ACCOUNT-001..004`, `MAPS-001..003`, `REVIEWS-001..003`, `RETURNS-001..002`, `VIP-001..004`, `PAYMENT-001..004`, `THEME-001..006`, `GLASS-001..006`, `MERCH-001..006`, `RESP-001..003`, `QA-001`, and `ADMIN-001..009`.
- Included Section 3 **Demo Removal & Real Implementation Tracker (`6` entries)** and Section 4 **Section 58 Completeness Gate (`30/30` items mapped)**.

---

## 13. Automated Verification Results (`apps/admin`)
All checks re-run after ALL source, test, backlog, and report edits:
1. `npm run typecheck` (`tsc --noEmit`): **0 errors (PASS)**
2. `npm test` (`node --import ./tests/tsLoader.mjs --test --test-concurrency=2 "tests/*.test.tsx"`): **48/48 PASS (`0` failed, `0` skipped)** (`42` baseline tests + `6` tests in `tests/phase961MerchandisingControl.test.tsx`)
3. `npm run build` (`tsc -b && vite build`): **PASS**
   - Entry JS (`index-*.js`): `579.80 kB` raw / **`149.12 kB` gzip**
   - Entry CSS (`index-*.css`): `54.10 kB` raw / **`9.92 kB` gzip**
   - Lazy route chunks verified cleanly separated (`CollectionsDropsPage`, `PreOrdersPage`, `DiscountsPage`, `HomepageEditorPage`).

---

## 14. Edge CDP Browser Verification & Visual Evidence (`7` BEFORE + `19` AFTER PNGs)
- Verified across **12 emulated viewports** (`320x568` through `3840x2160`) × `6` merchandising routes (`/collections`, Drops tab, `/pre-orders`, `/discounts`, `/discounts?preview=qa`, `/homepage-editor`, `/homepage-editor?preview=qa`) plus **14 Admin regression routes** (`0` horizontal overflow, `0` uncaught JS page errors).
- **Important Evidence Boundary:** Live error handling (`500` non-optimistic collection publish failure, `503` service unavailable banner, `403` `INVENTORY_STAFF` restricted view, `401` login redirect) was verified using Chrome/Edge CDP Fetch interception against the local dev server; interactive QA screenshots used isolated development fixtures (`?preview=qa`). This report does **not** claim live end-to-end backend DB persistence execution or physical mobile hardware testing.
- Visual review caught initial `Actions` crowding on desktop Pre-Orders and a truncated `Scheduled (Future...)` KPI label on Collections; both were repaired in `PreOrderDirectory.tsx` and `CollectionKpiCards.tsx`, re-tested, and verified clean across all `19` inspected AFTER screenshots in `apps/admin/docs/phase9-6-1/`.

---

## 15. Explicit Chat Questions for Dev & Sadar (Section 59)

### Questions for Dev (Backend & Auth Readiness)
1. **Customer Auth Compatibility:** Confirm exact Customer Auth cookie, CSRF/Origin behavior, and Google Sign-In flow compatibility for Stage B cleanup (`AUTH-001`–`AUTH-005` — removing Admin switcher & public preview links from Customer login/Member Access drawer).
2. **Customer Profile & Verification Fields:** Confirm live `/api/v1/customer/profile` response fields for real `email_verified`, `mobile_verified`, and non-mock customer identity (`ACCOUNT-001`, `ACCOUNT-003`).
3. **VIP Pass Tier Endpoints:** Confirm whether VIP Pass (`Regular 1–4`, `Loyal 5–9`, `Elite 10–19`, `VIP 20+` delivered non-refunded orders; cancelled excluded) will be computed server-side from delivered orders (`GET /api/v1/customer/profile` or dedicated claim) (`VIP-001`–`VIP-002`).
4. **Customer/Admin Sync Contracts:** Confirm `/api/v1/customer/reviews`, 13-state customer `/api/v1/returns/*` timeline events, and Saved Address coordinate/PIN persistence into `/api/v1/checkout/quote` (`REVIEWS-001`, `RETURNS-001`, `MAPS-003`).
5. **Payment & Invoice Motion Reference (`PAYMENT-001`–`PAYMENT-003`, Section 52):** Share the agreed payment confirmation + invoice-generation reel/animation specification and backend `/payments/cashfree/verify` + `/orders/:id/invoice` status-polling contract so Frontend Stage E only triggers after real backend confirmation.
6. **Admin Merchandising Live Contract (`MERCH-001`–`MERCH-004`):** Confirm `PUT /admin/collections/:id/products`, `POST /admin/drops/:id/evaluate-schedule`, and `GET /admin/pre-orders/:id/customers` against the current `origin/backend` server ahead of Stage G testing.

### Questions for Sadar (Supabase Schema, Migrations & External Providers)
1. **Wishlist & Preference Persistence (`ACCOUNT-004`):** Confirm whether `public.wishlists` and user appearance preference storage are queued for v1.1 migrations or remain out of v1.0.
2. **Google Maps vs Shiprocket Telemetry (`MAPS-001`–`MAPS-002`):** Confirm Google Maps API key scoping/restriction policy for Customer Saved Address picker (`Select from Google Maps`) separately from Shiprocket courier webhook telemetry.
3. **Cloudinary & Transactional Mailer (`REVIEWS-002`, `ADMIN-001`, Invoice Emails):** Confirm staging `.env` readiness for signed Cloudinary uploads (`reviews` & `collections/drops/hero` media) and Resend/SMTP transactional delivery (`staff accept-invite` & invoice emails currently blocked locally with `503 NOTIFICATIONS_NOT_CONFIGURED`).
4. **VIP Storage Decision (`VIP-001`):** Confirm if VIP tier calculation queries `orders` directly or requires a dedicated migration/view (`loyalty_accounts` stays disabled in v1.0).
