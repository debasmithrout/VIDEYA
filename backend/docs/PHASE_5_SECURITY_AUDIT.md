# VIDEYA — PHASE 5 INDEPENDENT SECURITY AUDIT, CODE REVIEW & COMPATIBILITY VERIFICATION

**Branch Audited:** `backend` (`9b88e1e7519bb719ada22e9770619a82f6f21fff` + uncommitted Phase 1–5 working tree)  
**Frontend Reference Inspected (Read-Only):** `origin/feature/fe-stylish-3d-winterwear` (`apps/admin/`)  
**Database Reference Inspected (Read-Only):** `docs/DATABASE_SCHEMA.md`, `origin/database`, `supabase/`, `integrations/`

---

## 1. Audit Scope & Files Inspected

Every backend Phase 5 module, shared middleware, adapter boundary, and test suite was inspected line by line:
- Shared utilities & core: `backend/src/utils/ist.ts`, `backend/src/utils/adminAudit.ts`, `backend/src/utils/url.ts`, `backend/src/middleware/auth.ts`, `backend/src/middleware/csrf.ts`, `backend/src/middleware/errorHandler.ts`, `backend/src/middleware/openapi.ts`, `backend/src/config/env.ts`, `backend/src/app.ts`, `backend/src/routes/index.ts`.
- Phase 5 modules: `admin-dashboard/`, `admin-catalog/`, `admin-inventory/`, `admin-orders/`, `admin-collections/`, `admin-preorders/`, `admin-finance/`, `admin-auth/routes.ts`, `rbac/permissions.ts`, `payments/cashfreeAdapter.ts`, `shipping/ports.ts`.
- Phase 5 tests: `tests/helpers/inMemoryPhase5Deps.ts`, `tests/adminDashboardCatalog.test.ts`, `tests/adminInventoryOrdersFulfilment.test.ts`, `tests/adminCollectionsPreordersAnalytics.test.ts`, `tests/phase5SecurityRegression.test.ts`, `tests/openapi.test.ts`.

---

## 2. RBAC & Authentication Verification (All 5 Roles)

Compared `backend/src/modules/rbac/permissions.ts` (`ROLE_PERMISSIONS`) against `apps/admin/src/context/AdminAuthContext.tsx` (`ROLE_PERMISSIONS`):

| Role | Permission Count | Cost & Financial Isolation Enforced | Verified Conflicts Resolved |
|---|---|---|---|
| `OWNER` | 36 | Full read/write (`products:cost_read`, `analytics:financial_details`, `orders:id/refund`) | Full profit waterfall, expenses, refunds & COGS |
| `MANAGER` | 28 | `costPriceInr` omitted/rejected; `/finance/expenses` & `/profit` return `403`; refund returns `403`; CSV strips cost columns | `dashboard:view` & `finance:read` allowed without `analytics:financial_details` |
| `INVENTORY_STAFF` | 7 | No order/customer access (`403` on `/admin/orders`, `/finance/orders`, `/finance/expenses`, `/finance/profit`); `productCostInr: null` on `/finance/products`; `costPriceInr` omitted | Inventory adjustments audited with server-derived actor attribution |
| `ORDER_STAFF` | 12 | `403` on `/admin/inventory`, `/admin/products`, `/finance/products`, `/finance/expenses`, `/finance/profit`, `/orders/:id/refund` | Scoped cleanly to order lifecycle & Shiprocket manifest |
| `CONTENT_STAFF` | 12 | `403 FORBIDDEN_ROLE` across ALL `/admin/finance/*` routes, `/admin/orders`, `/admin/inventory` | Scoped to catalog metadata, images, collections, drops & signed uploads |

Security invariants verified:
- All `/api/v1/admin/*` endpoints pass through `requireAdminAuth` (active session + `staff.active === true` check) and strict permission/role middleware.
- Customer cookies (`videya_customer_session`) cannot authenticate Admin routes.
- Global `csrfGuard` inside `/api/v1` blocks disallowed `Origin`/`Referer` headers and non-JSON HTML form payloads on cookie-authenticated unsafe mutations.
- Pino logger redacts `authorization`, `cookie`, `x-client-secret`, `x-client-id`, `x-webhook-signature`, `x-api-key`, `x-shiprocket-signature`, `*.apiSecret`, and secret tokens.

---

## 3. Admin Frontend Endpoint Compatibility Matrix

| Frontend Contract / Feature | Backend Endpoint(s) | Classification | Notes |
|---|---|---|---|
| Admin Auth (`adminAuthService.ts`) | `POST /admin/auth/login`, `GET /admin/auth/session`, `POST /admin/auth/logout`, `/recover`, `/reset-password` | **EXACT MATCH** | Dual HttpOnly cookie + CSRF origin check aligned |
| Selling & GST Overview (`sellingGstService.ts`) | `GET /admin/finance/overview` | **EXACT MATCH** | Query `preset/start/end/tz`, `FinanceOverviewMetrics` shape & null expenses/profit for non-OWNER |
| Selling & GST Trends (`sellingGstService.ts`) | `GET /admin/finance/sales-trends` | **EXACT MATCH** | Returns `daily/weekly/monthly/yearly` `SalesTrendPoint[]` with null cost/profit when restricted |
| GST Summary (`sellingGstService.ts`) | `GET /admin/finance/gst-summary` | **EXACT MATCH** | Returns `GST DATA PENDING BACKEND` banner when GST snapshots are incomplete |
| Expenses Ledger (`sellingGstService.ts` + Handoff §1) | `GET/POST /admin/finance/expenses` | **EXACT MATCH** | `OWNER`-only (`analytics:financial_details`), records audit log on write |
| Profit Waterfall (`sellingGstService.ts`) | `GET /admin/finance/profit` | **EXACT MATCH** | `OWNER`-only, `calculable: false` when COGS or expenses incomplete (never coerces null to 0) |
| Product Finance Table (`sellingGstService.ts`) | `GET /admin/finance/products` | **EXACT MATCH** | `finance:read` + `products:read`; `productCostInr: null` unless `OWNER` |
| Order Finance Ledger (`sellingGstService.ts`) | `GET /admin/finance/orders` | **EXACT MATCH** | `finance:read` + `orders:read`; `actualCourierExpenseInr` stripped unless `OWNER` |
| Report Export | `GET /admin/finance/reports/export` | **COMPATIBLE WITH DOCUMENTED OPTIONAL FIELDS** | Server CSV export (`finance:export`); `SellingGstPage` currently exports client-side from API data |
| Admin Dashboard | `GET /admin/dashboard/summary` | **FRONTEND-OWNED GAP** | `DashboardPage.tsx` still reads `AdminStoreContext` dev fixtures until frontend integration PR; backend contract ready |
| Products / Categories / Variants / Images | `/admin/products*`, `/admin/categories*`, `/admin/variants*`, `/admin/media/upload-signature` | **FRONTEND-OWNED GAP** | `ProductsPage.tsx` still uses `AdminStoreContext` dev fixtures until frontend integration PR |
| Inventory & Movements | `GET /admin/inventory`, `PATCH /admin/inventory/variants/:id`, `GET /admin/inventory/movements` | **FRONTEND-OWNED GAP** | `InventoryPage.tsx` still uses `AdminStoreContext` dev fixtures until frontend integration PR |
| Orders, Refunds & Shiprocket Manifest | `/admin/orders*`, `/admin/shipping/manifest`, `/admin/shipments`, `/webhooks/shiprocket` | **FRONTEND-OWNED GAP** | Note: `OrdersPage.tsx` uses `'pending'`/`'ready_for_dispatch'` UI labels whereas authoritative Phase 4/5 backend `InternalOrderStatus` uses `'payment_pending'`/`'packed'` — frontend adapter should map these on integration |
| Collections & Drops | `/admin/collections*`, `/admin/drops*`, `/catalog/collections`, `/catalog/drops` | **FRONTEND-OWNED GAP** | `CollectionsDropsPage.tsx` still uses `AdminStoreContext` dev fixtures until frontend integration PR |
| Pre-Orders | `/admin/pre-orders*` | **FRONTEND-OWNED GAP** | `PreOrdersPage.tsx` still uses `AdminStoreContext` dev fixtures until frontend integration PR |
| Activity Logs | `GET /admin/logs` | **COMPATIBLE WITH DOCUMENTED OPTIONAL FIELDS** | Returns array envelope matching Phase 2; `ActivityLogsPage.tsx` still reads `AdminStoreContext` until wired |

---

## 4. Confirmed Defects Found & Fixed During Stage 7

1. **[HIGH] Missing `initiateRefund` on `CashfreeHttpAdapter` & Premature Completion of `PENDING` Refunds**
   - **Location:** `src/modules/payments/cashfreeAdapter.ts`, `src/modules/admin-orders/service.ts`
   - **Root Cause:** `CashfreeHttpAdapter` did not implement `initiateRefund()`, causing live Cashfree deployments to throw `503`. Additionally, `AdminOrdersService.refundOrder()` treated gateway `PENDING`/`ONHOLD` responses as `'completed'` and marked orders `refunded` prematurely, and did not validate optional partial `amountPaise` bounds.
   - **Fix:** Implemented `CashfreeHttpAdapter.initiateRefund()` against Cashfree PG `/orders/{order_id}/refunds` (`POST`, `x-idempotency-key`); updated `refundOrder()` to keep `PENDING`/`ONHOLD` refunds in `status: 'pending'` / `paymentStatus: 'refund_required'`, reject `'CANCELLED'` with `502 REFUND_REJECTED`, block concurrent retries with `409 REFUND_ALREADY_IN_PROGRESS`, validate refund amounts against `finalPayablePaise`, and mark `refunded` strictly on `SUCCESS`.

2. **[HIGH] Shiprocket Webhook Re-Serialized Body Instead of Capturing Raw Wire Bytes & Lacked Monotonic Scan Guard**
   - **Location:** `src/modules/admin-orders/routes.ts`, `src/modules/admin-orders/service.ts`
   - **Root Cause:** `routes.ts` passed `JSON.stringify(request.body)` instead of untouched raw wire bytes to `verifyWebhookSignature`. Delayed out-of-order Shiprocket scans (e.g., `in_transit` arriving after `delivered`) attempted an invalid transition throwing `409`.
   - **Fix:** Registered an encapsulated raw-buffer JSON parser inside `adminOrdersRoutes` setting `request.rawWebhookBody`, and added monotonic status ranking in `processShiprocketWebhook` so duplicate/stale scans return `{ processed: false }` cleanly without regressing terminal state.

3. **[HIGH] Double CSV Escaping, Cancelled-Order Refund Double-Subtraction & Export Cost Column Guard**
   - **Location:** `src/modules/admin-finance/service.ts`
   - **Root Cause:** `exportReportCsv()` called `escapeCsvCell` both during row construction and again on join, triple-quoting strings with commas/quotes. Additionally, `computeAggregate()` skipped `cancelled` orders from `grossProductSalesPaise` while still subtracting their `refundedPaise` from `netRevenuePaise` (yielding negative revenue). Product CSV cost column visibility also now strictly checks both `products:cost_read` and `analytics:financial_details`, and filenames are sanitized.
   - **Fix:** Fixed `escapeCsvCell` single-pass escaping, separated `refundedAgainstIncludedSalesPaise`, excluded `refunded` orders from positive product net sales rows, and hardened filename & permission checks.

4. **[MEDIUM] Pre-Order Window Start Enforcement, State Transition Validation & Duplicate Order Guard**
   - **Location:** `src/modules/admin-preorders/service.ts`
   - **Root Cause:** `updateCampaign()` allowed arbitrary status jumps across the 8 pre-order states; `reserveAllocation()` checked `closeDateIst` but not `openDateIst` and did not prevent duplicate allocations for the same `orderNumber`.
   - **Fix:** Added explicit `ALLOWED_PREORDER_TRANSITIONS`, `nowMs < openMs` check (`409 PREORDER_NOT_STARTED`), and duplicate `orderNumber` guard (`409 DUPLICATE_PREORDER_RESERVATION`).

5. **[MEDIUM] Stored XSS URI Scheme Risk on Admin Media URLs & Missing Pino Secret Redaction Paths**
   - **Location:** `src/utils/url.ts`, `src/modules/admin-catalog/service.ts`, `src/modules/admin-collections/service.ts`, `src/modules/admin-preorders/service.ts`, `src/app.ts`
   - **Root Cause:** Media URL strings permitted `javascript:` / `data:` schemes; Pino logger redaction lacked `x-api-key`, `x-shiprocket-signature`, `x-client-id`, and `*.apiSecret`.
   - **Fix:** Added `assertSafeMediaUrl` enforcing `https://`, `http://`, or site-relative `/` paths across all media inputs, and expanded Pino `redact.paths`.

6. **Regression Tests Added:** [phase5SecurityRegression.test.ts](file:///C:/Users/debas/VIDEYA/backend/tests/phase5SecurityRegression.test.ts) covering unconfigured fail-closed `503` behavior, `CashfreeHttpAdapter.initiateRefund`, `PENDING` refund blocking duplicate retry, raw-wire Shiprocket webhook capture + stale scan non-regression, `javascript:` URL blocking, single-pass CSV escaping, cancelled-refund net revenue non-negativity, and pre-order state/open-date/duplicate-order enforcement.

---

## 5. Supabase Schema & External Integration Dependencies (Not Live-Tested)

Important: No live PostgreSQL or external API calls were executed during this audit; `supabase/migrations/` currently contains `.gitkeep` only and `docs/DATABASE_SCHEMA.md` is a skeleton header document.

All production Phase 5 adapters currently **fail closed (`503 DATABASE_SERVICE_UNCONFIGURED` / `503 MEDIA_STORAGE_UNCONFIGURED` / `503 SHIPPING_CONFIGURATION_UNAVAILABLE`)** when database schema, RPCs, or provider credentials are absent:

| Repository / Provider Port | Status | Exact Missing Sadar DB / Integration Dependency |
|---|---|---|
| `SupabaseAdminCatalogRepository` | **Schema & RPC pending** | `categories`, `products` (with restricted `cost_price_inr`), `product_variants` (unique `sku`, `CHECK stock_qty >= 0`), `product_images` + RLS blocking anon/customer reads of `cost_price_inr` |
| `SupabaseAdminInventoryRepository` | **RPC pending** | `stock_movements` (append-only triggers/RLS denying `UPDATE`/`DELETE`), `admin_adjust_variant_stock_atomic` RPC with row-level `FOR UPDATE` locking + `idempotency_key` unique constraint |
| `SupabaseAdminOrdersRepository` | **Schema pending** | `shipments` (`order_id`, unique `awb_code`), `order_refunds`, `delivery_otp_verified_at` & courier webhook idempotency deduplication table (`provider = 'shiprocket'`) |
| `SupabaseAdminCollectionsRepository` | **Schema pending** | `collections`, `drop_campaigns` (`launch_date_ist`, `end_date_ist`), RLS restricting storefront to `published = true` & live drops |
| `SupabaseAdminPreOrdersRepository` | **RPC pending** | `pre_order_campaigns`, `pre_order_reservations` (`UNIQUE (pre_order_id, order_number)`), atomic `reserve_preorder_allocation_atomic` RPC isolated from `product_variants.stock_qty` |
| `SupabaseAdminFinanceRepository` & `DashboardDataSourcePort` | **Schema / SQL views pending** | `order_item_cost_snapshots`, `financial_expenses`, `credit_notes`, IST (`AT TIME ZONE 'Asia/Kolkata'`) aggregate queries/RPCs so aggregation executes in PostgreSQL without loading all rows into Node memory |
| `ShippingProviderPort` | **Adapter boundary ready** | Wire `integrations/shiprocket` authentication, AWB/manifest creation, and verified webhook HMAC/token check |
| `MediaStorageProviderPort` | **Env signature implemented** | Requires valid `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` in production |

---

## 6. Final Stage 7 Security Verdict

- **Automated Checks (Latest Run Post-Fix):** `npm.cmd run typecheck` (`0`), `npm.cmd test` (**20 test files passed, 82 tests passed, 0 failed, 0 skipped** — mocked in-memory repository doubles for business logic and fail-closed `503` checks against unconfigured runtime adapters), `npm.cmd run build` (`0`), `git diff --check` (`0`).
- **Verdict:** **Audit-cleared for Phase 5 backend-owned application logic, RBAC, fail-closed guards, and contract alignment.** Production rollout remains cleanly gated on Sadar's `supabase/` schema + RPC migrations, `integrations/shiprocket` adapter wiring, and live integration verification in `testing`.
