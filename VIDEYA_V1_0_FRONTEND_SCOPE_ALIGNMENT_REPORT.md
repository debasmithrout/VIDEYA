# VIDEYA V1.0 — Final Frontend Scope Alignment & Completion Report

**Date:** 2026-12-14  
**Branch:** `feature/fe-stylish-3d-winterwear`  
**Prior Baseline Commit Verified:** `6f693559f7cf63b8db6d05a1b4cfb622b2974e61` (previous reference `9769660df831f390f791c1026bf794ca3fbfc3e2`)  
**Backend Reference Inspected (Read-Only):** `origin/backend` @ `2ec33246919e94bc50368a2215f7176550abf1bd`  
**Database Reference Inspected (Read-Only):** `origin/database` @ `0f357c0fc96f776bb790ff2b39f2621f52a16cb0`  

---

## 1. Existing Functionality Preserved

- **Homepage & 3D Lookbook:** Section order 1–4 preserved identically (`The State of Being Ready` Hero -> `TRY THE LOOK` white 3D Runway Lookbook with drag-to-bag & tap-to-add -> `Winterwear & Live Drops` -> `Sequential Release Windows`), along with Winter Sale campaign banner, Category desktop bento grid fix, and all downstream sections.
- **Storefront Commerce:** Auth (`POST /auth/login`, `/register`, `/logout`, `/verify-contact`), Account profile/addresses/orders/delivery OTP/returns, localStorage Wishlist, Cart variant identity (`productId + size + colorName`), Save for Later, Checkout & Cashfree TEST SDK flow, COD, and Category Size Guide (`sizeChartFixtures.ts`).
- **Admin Operations:** Auth & RBAC (`OWNER`, `MANAGER`, `INVENTORY_STAFF`, `ORDER_STAFF`, `CONTENT_STAFF`), Dashboard, Products & Variants (`initialStockQty` on create, Cloudinary signed media upload + attach), Inventory adjustments, Collections & Drops, Pre-Orders, Orders & Shipments, 13-state Returns lifecycle, Staff invite & activate/suspend, Selling & GST analytics, Activity Logs.

---

## 2. Features Verified as V1.0 (`origin/backend @ 2ec33246`)

- **Customer:**
  - Auth, profile & addresses (`credentials: 'include'`, `Origin`/`Referer` + JSON `Content-Type`; no invented `X-CSRF-Token` header or `/csrf` endpoint).
  - Product listing, filtering, predictive search (`GET /api/v1/products?q=<query>` — see Schema Note below), PDP & category-based local size guide (`ProductSizeChartModal.tsx`).
  - Cart sync strictly via `POST /api/v1/cart/items` + `GET /api/v1/cart` (`cartSyncService.ts`).
  - Checkout validation (`POST /api/v1/checkout/cart/validate`), coupon validation (`POST /api/v1/checkout/coupons/validate`), quote & shipping serviceability (`POST /api/v1/checkout/quote`), payment methods, Cashfree hosted payment + server verification (`POST /api/v1/checkout/payments/verify`, never trusting redirect query parameters alone), and COD.
  - Reviews: product review list/eligibility, multi-item order review state (`OrderItemReviewAction` renders `Rate Product` vs `Review Submitted` + `View Review` per order item), signed Cloudinary media upload (`POST /customer/reviews/media/sign` -> direct FormData to Cloudinary without app cookies -> `POST /customer/reviews/media/confirm`; max 4 images, 5 MB each, JPEG/PNG/WebP, `videya/reviews`).
  - Customer Returns (`GET /customer/returns`, `POST /customer/returns` with `Idempotency-Key`, `GET /customer/returns/:returnId`, `POST /customer/returns/:returnId/cancel`) and Delivery OTP (`GET` status, `POST` resend with `{}` JSON body and 60s cooldown, OTP code never exposed).
- **Admin:**
  - Products & Variants using `initialStockQty` (`createAdminProduct`), signed Cloudinary upload + attach, status changes.
  - Inventory list/adjustments (size filter locked to `XXS–XXXL` in v1.0).
  - 13-state Admin Returns lifecycle + OWNER-only Cashfree refund & reconciliation.
  - Staff invitation (`POST /admin/staff/invite`) and activation/suspension (`PATCH /admin/staff/:staffId/status`).
  - Selling & GST Count finance module (`/admin/finance/*`).

---

## 3. V1.1 Features Safely Deferred (`VITE_ENABLE_V1_1_FEATURES=true` to restore)

Controlled cleanly by [apps/customer/src/config/v1Scope.ts](file:///c:/Users/visha/VIDEYA/apps/customer/src/config/v1Scope.ts) (`V1_CUSTOMER_SCOPE`) and [apps/admin/src/config/v1Scope.ts](file:///c:/Users/visha/VIDEYA/apps/admin/src/config/v1Scope.ts) (`V1_ADMIN_SCOPE`). Source files and saved browser `localStorage` data remain preserved.

1. **Wishlist DB Sync (`enableWishlistDbSync: false`):** `localStorage` wishlist retained; `/customer/wishlist` & `/customer/wishlist/merge` disabled.
2. **Customer & Admin Style Gallery (`enableStyleGallery: false`, `enableStyleGalleryModeration: false`):** Hidden `<StyleGallerySection />` in `HomePage`/`LookbookPage` and hidden `Style Gallery` moderation tab in Admin `ReviewsPage`.
3. **Review Helpful Votes (`enableReviewHelpfulVotes: false`):** Hidden `Helpful?` vote action & `most_helpful` sort option in `ProductReviewsSection`.
4. **Back-in-Stock Alerts & Restock Demand (`enableBackInStockAlerts: false`, `enableRestockDemand: false`):** Customer OOS card shows neutral out-of-stock notice without `/notify-me`; Admin `InventoryPage`/`AnalyticsPage` hide Restock Demand & skip `/admin/inventory/restock-demand`.
5. **Admin Customers CRM (`enableCustomersCrm: false`):** Hidden from sidebar; direct route renders clean v1.1 deferred notice without calling `/admin/customers`.
6. **Admin Discounts/Coupon CRUD (`enableDiscountsCrud: false`):** Hidden from sidebar; direct route shows policy notice (Customer checkout coupon validation remains active).
7. **Admin Staff Role Reassignment (`enableStaffRoleReassignment: false`):** Replaced existing-staff role `<select>` in `StaffRolesPage` with read-only `<StatusBadge />`.
8. **Admin Settings CRUD (`enableBrowserSettingsCrud: false`):** Hidden from sidebar; direct route renders read-only env/seed policy info with zero browser storage/mutation forms.
9. **Admin Homepage & Lookbook CMS (`enableHomepageCms: false`, `enableLookbookCms: false`):** Customer `HeroBannerBand` skips `GET /homepage`; Admin hides `/homepage-editor` nav item and `Editorial Looks` tab in `CollectionsDropsPage`.
10. **Numeric Trouser (`28–42`) & Footwear (`6–12`) Sizes (`enableNumericSizes: false`):**
    - Customer `FilterControls` hides `Trousers (28 – 42)` & `Footwear (6 – 12)` filter groups in v1.0 (`Apparel (XXS – 3XL)` active).
    - Customer `CheckoutPage` detects deferred numeric sizes in saved bags cleanly (`hasUnsupportedV1Sizes`) and warns non-destructively without deleting or fabricating replacement variants.
    - Admin `ProductsPage` & `InventoryPage` restrict variant creation and size filtering to backend-supported `XXS–XXXL` (`V1_BACKEND_SIZES`), while preserving any existing legacy numeric variants cleanly with `(v1.1 numeric)` read-only labels. (`FREE` is not used anywhere.)

---

## 4. Exact API Routes Used vs. Unsupported Calls Disabled

- **Active V1.0 APIs:**
  - Public/Catalog: `GET /api/v1/products`, `/products/:idOrSlug`, `/collections`, `/deals`, `/drops`, `GET /api/v1/reviews/product/:id`
  - Auth/Account: `POST /auth/login`, `/register`, `/logout`, `/verify-contact`, `GET /customer/overview`, `/customer/profile`, `PATCH /customer/profile`, `GET/POST/PATCH/DELETE /customer/addresses*`
  - Cart/Checkout: `GET /cart`, `POST /cart/items`, `PATCH/DELETE /cart/items/:id`, `POST /checkout/cart/validate`, `POST /checkout/coupons/validate`, `POST /checkout/quote`, `GET /checkout/payment-methods`, `POST /checkout/orders`, `POST /checkout/payments/verify`
  - Reviews/Returns/OTP: `GET /customer/reviews/eligibility`, `GET /customer/reviews/order-item/:orderItemId`, `POST /customer/reviews`, `POST /customer/reviews/media/sign`, `POST /customer/reviews/media/confirm`, `GET /customer/orders/:orderId/delivery-otp`, `POST /customer/orders/:orderId/delivery-otp/resend`, `GET /customer/orders/:orderId/return-eligibility`, `GET/POST /customer/returns*`, `POST /customer/returns/:returnId/cancel`
  - Admin: `/admin/auth/*`, `/admin/dashboard/summary`, `/admin/products*`, `/admin/inventory*`, `/admin/collections*`, `/admin/drops*`, `/admin/pre-orders*`, `/admin/orders*`, `/admin/shipments*`, `/admin/returns*`, `/admin/finance/*`, `/admin/staff*`, `/admin/activity-logs`
- **Disabled / Not Called in V1.0:**
  - `POST /api/v1/cart/merge`
  - `GET /api/v1/products/search/suggest`
  - `GET /api/v1/shipping/serviceability`
  - `GET /api/v1/homepage`, `POST /api/v1/admin/homepage/*`
  - `/api/v1/customer/wishlist*`
  - `/api/v1/gallery*`, `/api/v1/admin/gallery*`
  - `POST /api/v1/reviews/:reviewId/helpful`
  - `POST /api/v1/products/:id/variants/:variantId/notify-me`, `/api/v1/customer/stock-alerts*`, `/api/v1/admin/inventory/restock-demand`
  - `/api/v1/admin/customers`, `/api/v1/admin/discounts`, `/api/v1/admin/settings`

> **Catalog Search Query Param Note (`origin/backend @ 2ec33246`):**  
> `backend/src/modules/catalog/validators.ts` defines `CatalogListQuerySchema` with `.strict()` accepting query key `q` (transformed to `search`), NOT `search`. Customer requests `GET /api/v1/products?q=<query>` to comply cleanly with the live backend Zod validator without HTTP 400 rejections.

---

## 5. Remaining Backend & Database Staging Dependencies

1. Staging Supabase deployment & migrations from `origin/database @ 0f357c0f`.
2. Deployed staging backend (`origin/backend @ 2ec33246`) and setting `VITE_API_BASE_URL` on Customer & Admin Vercel/staging builds.
3. Setting `VITE_CASHFREE_ENV=sandbox` alongside Cashfree sandbox keys, Shiprocket sandbox credentials, Cloudinary presets, and backend `CORS_ORIGINS` allowlisting Customer & Admin Preview origins.

---

## 6. Verification Results (Post Final Edit)

- **Customer `tsc --noEmit`:** **PASS** (`exit 0`)
- **Customer `vite build`:** **PASS** (`exit 0`, 1684 modules)
- **Customer Automated Tests (13 files):** **PASS — 54/54 passed, 0 failed, 0 skipped** (`CUSTOMER_TESTS_EXIT=0`)
- **Admin `tsc --noEmit`:** **PASS** (`exit 0`)
- **Admin `vite build`:** **PASS** (`exit 0`, 1627 modules)
- **Admin Automated Tests (4 files):** **PASS — 15/15 passed, 0 failed, 0 skipped** (`ADMIN_TESTS_EXIT=0`)
- **Browser Responsive QA (`360px`–`1440px`):** **BLOCKED** — Chrome DevTools remote debugging unavailable on this host (`ENOENT: DevToolsActivePort` missing). Live HTTP 200 route checks verified instead.

---

## 7. Updated Vercel Preview Deployments (Preview ONLY)

- **Customer Preview (`videya-customer`):** `https://videya-customer-mnantn8b1-videya.vercel.app` (`dpl_7qLPg4sENRctjwBPcACco4AUnSrT`, `environment: preview`, `productionUrl: null`) — `/`, `/collections/all`, `/lookbook`, `/checkout` verified `HTTP 200`.
- **Admin Preview (`videya-admin`):** `https://videya-admin-g9taz9em6-videya.vercel.app` (`dpl_1jV1YScjoytMsxhpNx1RwvL87zUa`, `environment: preview`, `productionUrl: null`) — `/login`, `/returns`, `/products` verified `HTTP 200`.

---

## 8. Modified & Added Files in Scope Alignment Pass

- Customer: `apps/customer/src/config/v1Scope.ts`, `apps/customer/src/App.tsx`, `apps/customer/src/components/catalog/BackInStockNotifyCard.tsx`, `apps/customer/src/components/catalog/FilterSidebar.tsx`, `apps/customer/src/components/home/HeroBannerBand.tsx`, `apps/customer/src/components/reviews/ProductReviewsSection.tsx`, `apps/customer/src/pages/HomePage.tsx`, `apps/customer/src/pages/LookbookPage.tsx`, `apps/customer/src/pages/ProductDetailPage.tsx`, `apps/customer/src/pages/CheckoutPage.tsx`, `apps/customer/src/pages/account/CustomerWishlistPage.tsx`, `apps/customer/src/services/cartSyncService.ts`, `apps/customer/src/services/catalogService.ts`, `apps/customer/src/services/deliveryService.ts`, `apps/customer/tests/phase3CartAndCheckout.test.tsx`, `apps/customer/tests/phase6BackInStock.test.tsx`, `apps/customer/tests/phase7CampaignsAndHomepage.test.tsx`, `apps/customer/tests/v1ScopeAlignment.test.tsx`
- Admin: `apps/admin/src/config/v1Scope.ts`, `apps/admin/src/components/layout/AdminLayout.tsx`, `apps/admin/src/pages/AnalyticsPage.tsx`, `apps/admin/src/pages/CollectionsDropsPage.tsx`, `apps/admin/src/pages/CustomersPage.tsx`, `apps/admin/src/pages/DiscountsPage.tsx`, `apps/admin/src/pages/HomepageEditorPage.tsx`, `apps/admin/src/pages/InventoryPage.tsx`, `apps/admin/src/pages/ProductsPage.tsx`, `apps/admin/src/pages/ReviewsPage.tsx`, `apps/admin/src/pages/SettingsPage.tsx`, `apps/admin/src/pages/StaffRolesPage.tsx`, `apps/admin/tests/v1ScopeAlignment.test.tsx`
- Report: `VIDEYA_V1_0_FRONTEND_SCOPE_ALIGNMENT_REPORT.md`
