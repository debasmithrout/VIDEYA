# VIDEYA — Frontend-Backend Integration Report (Against `origin/backend` @ `e8e67f65`)

**Date:** 2026-12-14  
**Frontend Branch:** `feature/fe-stylish-3d-winterwear`  
**Verified Backend Reference:** `origin/backend` @ `e8e67f65f33635073213a38615daf471bca0a151` (read-only contract reference)  
**Scope:** `apps/customer/**` and `apps/admin/**` (Zero modifications to `backend/**`, `supabase/**`, `integrations/**`, or database/RLS files)

---

## 1. Executive Summary

Both Customer (`apps/customer`) and Admin (`apps/admin`) applications have been aligned to `origin/backend@e8e67f65`. Every available backend endpoint across authentication, contact verification, customer overview/orders/returns/delivery OTP, checkout billing/Cashfree SDK payment verification, signed Cloudinary media uploads, catalog/deals/drops, and Admin operational modules (`dashboard`, `products/variants/media`, `inventory`, `collections/drops`, `pre-orders`, `orders/shipments/fulfillment/OTP`, `returns` 13-state lifecycle, `reviews`, `selling-gst` finance exports/expenses, `staff/logs`) is wired to exact backend contracts without fabricated live responses.

Live staging backend execution remains blocked at runtime until Dev deploys the backend API, configures CORS/CSRF origin allowlists for the Vercel Preview URLs, and sets `VITE_API_BASE_URL`.

---

## 2. Foundation & Transport Alignment (`apps/customer` & `apps/admin`)

- **Cookie Session Credentials (`credentials: 'include'`)**:
  - Updated `apps/customer/src/lib/apiClient.ts` so every `request()` call defaults `credentials: 'include'` cleanly while preserving explicit `RequestInit` overrides. Direct third-party uploads to Cloudinary intentionally omit `credentials: 'include'`.
  - Confirmed `apps/admin/src/services/adminApiClient.ts` sends `credentials: 'include'`, added `.put()` for `PUT /api/v1/admin/collections/:id/products`, and added `.getText()` for raw `text/csv` financial exports (`GET /api/v1/admin/finance/reports/export`).
- **CSRF & CORS Alignment Against `e8e67f65`**:
  - Verified from `origin/backend@e8e67f65` (`csrf.ts`, `security.ts`) that backend CSRF validates `Origin`/`Referer` + `Content-Type: application/json` rather than issuing a separate `/csrf` token header, and `security.ts` `allowedHeaders` only allows `Content-Type`, `Accept`, `Authorization`, `Idempotency-Key`, and `X-Request-Id`. No `X-CSRF-Token` header is injected on requests so preflights succeed against `e8e67f65`.
  - **Action for Dev**: Add both Preview Vercel origins to backend `CORS_ORIGINS` before live Preview integration testing.
- **Environment Templates & Type Definitions**:
  - Updated `apps/customer/.env.example` and created `apps/admin/.env.example` (including `VITE_API_BASE_URL`, `VITE_CUSTOMER_APP_URL`, `VITE_ADMIN_APP_URL`, `VITE_CASHFREE_ENV`, `VITE_CLOUDINARY_CLOUD_NAME`, `VITE_ENABLE_PREVIEW_DEMO`, `VITE_ADMIN_USE_FIXTURES`).
  - Added full `ImportMetaEnv` TypeScript declarations in `apps/customer/src/vite-env.d.ts` and `apps/admin/src/vite-env.d.ts`.

---

## 3. Customer Frontend Alignments (`apps/customer`)

| Feature Area | File(s) Updated | Backend Endpoint / Contract Aligned |
| --- | --- | --- |
| Account Overview DTO & Saved Address Summary | `src/types/account.ts`, `src/services/customerProfileService.ts`, `src/pages/account/CustomerAccountPage.tsx` | `GET /api/v1/customer/overview` (`profile`, `ordersSummary`, `recentOrders`, `savedAddressesCount`, `defaultAddress`) |
| Contact OTP Verification | `src/services/authService.ts`, `src/pages/AuthPage.tsx`, `src/pages/account/CustomerAccountPage.tsx` | `POST /api/v1/auth/verify-contact` (`{ identifier, verificationCode }`) |
| Homepage Deals & Drop Windows | `src/services/catalogService.ts` | `GET /api/v1/deals` (`{ items }`) and `GET /api/v1/drops/upcoming` + `/catalog/drops` (`{ items }`) preserving restored homepage section order (`HeroBannerBand` -> `LookbookStudio` -> `DealsPedestalStrip` -> `FlipWindowDeck`) |
| Checkout Guest 401 Suppression | `src/services/checkoutService.ts`, `src/pages/CheckoutPage.tsx` | Skips protected `/checkout/cart/validate`, `/checkout/quote`, `/checkout/payment-methods` calls while unauthenticated and not in Dev Preview |
| Cashfree v3 SDK & Payment Verification | `src/lib/cashfreeSdk.ts`, `src/services/checkoutService.ts`, `src/pages/CheckoutPage.tsx`, `src/pages/account/CustomerOrderDetailPage.tsx`, `src/App.tsx` | Launches Cashfree Web SDK v3 (`paymentSessionId`), handles `/checkout/payment-return` (`orderId`/`order_id`/`cf_order_id`), verifies strictly via `POST /api/v1/checkout/payments/verify`, and supports retry via `POST /api/v1/customer/orders/:orderId/retry-payment` |
| 3-Step Signed Cloudinary Review Uploads | `src/types/reviews.ts`, `src/services/reviewsService.ts`, `src/components/account/RateProductModal.tsx` | `POST /api/v1/customer/reviews` -> `POST /api/v1/customer/reviews/media/sign` -> direct FormData upload to Cloudinary (no cookies) -> `POST /api/v1/customer/reviews/media/confirm`, with per-image failure tracking & retry without duplicate review creation |
| Multi-Item Order Review Statuses | `src/pages/account/CustomerOrdersPage.tsx`, `src/pages/account/CustomerOrderDetailPage.tsx` | Per-item `OrderItemReviewAction` visibility across multi-item delivered orders and live `existingReviewId` state updates via `onSubmitted` |
| Account Stale Copy Cleanup | `src/pages/account/AccountSubSectionPage.tsx` | Removed obsolete Phase 5/6 roadmap wording where Reviews & Returns modules are now live (`CustomerReturnsPage` mounted on `/account/returns`) |

---

## 4. Admin Frontend Alignments (`apps/admin`)

| Module / Area | File(s) Updated | Backend Endpoint / Contract Aligned |
| --- | --- | --- |
| Order & Shipment Status Enums | `src/types/admin.ts`, `src/fixtures/adminFixtures.ts`, `src/components/layout/AdminLayout.tsx`, `src/pages/OrdersPage.tsx`, `src/pages/DashboardPage.tsx` | Aligned `OrderStatus` to 11 `InternalOrderStatus` values (`pending_payment`, `placed`, `payment_confirmed`, `processing`, `packed`, `shipped`, `out_for_delivery`, `delivered`, `cancelled`, `returned`, `refunded`) & aligned shipment enums |
| Unified Operational API Service & Store Hydration | `src/services/adminOperationsService.ts`, `src/context/AdminStoreContext.tsx` | Hydrates & mutates `/admin/dashboard/summary`, `/admin/products*`, `/admin/variants*`, `/admin/media/upload-signature`, `/admin/inventory/movements`, `/admin/inventory/variants/:variantId` (`Idempotency-Key`), `/admin/collections*` (`PUT /admin/collections/:id/products`), `/admin/drops*`, `/admin/pre-orders*`, `/admin/orders*` (`/fulfill`, `/delivery-otp/issue`), `/admin/shipping/manifest`, `/admin/staff*`, `/admin/logs` when `!usingDevFixtures` |
| Signed Catalog Media Upload | `src/pages/ProductsPage.tsx` | Signed Cloudinary upload on Front & Back garment media slots via `POST /api/v1/admin/media/upload-signature` |
| Delivery OTP Issue & Fulfill / Manifest Actions | `src/pages/OrdersPage.tsx`, `src/pages/ShippingPage.tsx` | Live `Fulfill Order`, `Issue Delivery OTP`, and `Create Manifest` controls wired to `e8e67f65` endpoints |
| Selling & GST Exports & Expenses | `src/services/sellingGstService.ts`, `src/pages/SellingGstPage.tsx` | Server CSV export (`GET /api/v1/admin/finance/reports/export`) and expense recording form (`POST /api/v1/admin/finance/expenses`) |
| 13-State Returns Queue | `src/types/returns.ts`, `src/services/adminReturnsService.ts`, `src/pages/ReturnsPage.tsx` | Verified all 13 `ALL_ADMIN_RETURN_STATUSES` states & role-gated actions (`Approve`, `Reject`, `Pickup`, `Receive`, `Inspect`, `Restock`, `Refund`, `Reconcile`) |

---

## 5. Backend Modules Verified Missing in `e8e67f65` (Honest Disclosures Preserved)

The following frontend modules/endpoints do **not** exist in `origin/backend@e8e67f65` and retain honest unavailable/pending disclosures in live mode rather than fabricated persistence:

1. **Admin**: `CustomersPage` (`GET /api/v1/admin/customers`), `DiscountsPage` (`/api/v1/admin/discounts`), `HomepageEditorPage` (`/api/v1/admin/homepage`), `SettingsPage` (`/api/v1/admin/settings`), Editorial Lookbook Admin CRUD (`/api/v1/admin/lookbook*`), Style Gallery moderation endpoints (`/admin/gallery*`), Inventory restock demand (`/admin/inventory/restock-demand`).
2. **Customer**: Review helpful vote persistence (`POST /reviews/:id/helpful`), Style Gallery public/upload endpoints (`/gallery*`), Wishlist sync API (`/customer/wishlist*`), Predictive search endpoint (`/products/search/suggest`), Pincode serviceability API (`/shipping/serviceability`), and numeric trouser/shoe sizes (`28-42`, `6-12`) in backend `SizeEnum`.
