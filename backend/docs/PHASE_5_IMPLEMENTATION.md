# VIDEYA Backend — Phase 5: Complete Admin Operations Implementation

> **Note:** Historical summary written at Phase 5 completion. The authoritative database schema & RPC contracts reside in [`PHASE_4_DATABASE_HANDOFF.md`](file:///c:/Users/debas/VIDEYA/backend/docs/PHASE_4_DATABASE_HANDOFF.md), [`PHASE_5_DATABASE_HANDOFF.md`](file:///c:/Users/debas/VIDEYA/backend/docs/PHASE_5_DATABASE_HANDOFF.md), and [`PHASE_6_DATABASE_HANDOFF.md`](file:///c:/Users/debas/VIDEYA/backend/docs/PHASE_6_DATABASE_HANDOFF.md).

**Branch:** `backend`  
**Status:** Implemented & Verified (awaiting Supabase schema/RPC migration & live Cashfree/Shiprocket/Cloudinary credentials in deployment)

---

## 1. Phase 5 Scope & Modules

Phase 5 adds server-authoritative Admin operations under `/api/v1/admin/*` plus public visibility-isolated catalog reads and verified courier delivery webhooks:

- `src/utils/ist.ts` — Asia/Kolkata (`IST`, UTC+05:30) date parsing, preset resolution (`today`, `yesterday`, `7d`, `30d`, `month`, `this_month`, `last_month`, `this_year`, `custom`), ISO-IST formatting, and weekly/monthly bucket keys.
- `src/utils/adminAudit.ts` — Audit snapshot redaction (redacts passwords, OTPs, tokens, secrets, and `costPriceInr` / unit cost fields) and `recordAdminMutationLog` attaching server-derived `adminId`, `adminName`, `adminRole`, and `requestId`.
- `src/modules/admin-dashboard/` — Dashboard KPI summary (`GET /api/v1/admin/dashboard/summary`) with per-permission metric slicing and strict `OWNER` (`analytics:financial_details`) financial gating.
- `src/modules/admin-catalog/` — Product CRUD, publish/unpublish/archive lifecycle validation, zero-stock product duplication, Category CRUD + orphan-safe deletion, Variant management (forbidding direct `stockQty` overwrites), Image metadata ordering/primary flag, and `MediaStorageProviderPort` (Cloudinary server-signed upload boundary).
- `src/modules/admin-inventory/` — Variant stock & reservation visibility (without cost leakage), atomic idempotent stock adjustments (`PATCH /api/v1/admin/inventory/variants/:variantId`), mandatory non-empty reasons, negative-stock rejection, and append-only stock movement history (`GET /api/v1/admin/inventory/movements`).
- `src/modules/admin-orders/` — Admin order listing/filtering/detail, permitted state transitions using Phase 4's `assertValidOrderTransition`, blocking unverified manual `delivered` overrides (`409 DELIVERY_VERIFICATION_REQUIRED`), internal staff notes, pre-dispatch cancellation with single-use stock release, `OWNER`-only idempotent Cashfree refunds (`POST /api/v1/admin/orders/:id/refund`), idempotent Shiprocket fulfilment manifests (`POST /api/v1/admin/shipping/manifest`, `POST /api/v1/admin/orders/:id/fulfill`), and signed courier tracking/delivery webhooks (`POST /api/v1/webhooks/shiprocket`).
- `src/modules/admin-collections/` — Collections CRUD/ordering/publish/archive, IST drop schedule CRUD & eligibility evaluation (`POST /api/v1/admin/drops/:id/evaluate-schedule`), plus public visibility-isolated endpoints (`GET /api/v1/catalog/collections`, `GET /api/v1/catalog/drops`) that never return drafts, archived items, or unlaunched drops.
- `src/modules/admin-preorders/` — 8-state Pre-order campaign management (`Draft`, `Scheduled`, `Open`, `Sold Out`, `Closed`, `Fulfillment`, `Completed`, `Cancelled`), IST date-window validation, atomic quota reservation (`POST /api/v1/admin/pre-orders/:id/reserve`) strictly isolated from `product_variants.stock_qty`.
- `src/modules/admin-finance/` — Selling & GST analytics (`/admin/finance/overview`, `/sales-trends`, `/gst-summary`, `/expenses`, `/products`, `/orders`, `/profit`, `/reports/export`) using integer paise arithmetic, committed GST/credit-note aggregation (`GST DATA PENDING BACKEND` when snapshots missing), null-safe profit waterfall (`calculable: false` when COGS or expense ledgers are incomplete), strict role & column scoping, CSV formula-injection neutralization, and audit logging.
- `src/modules/admin-auth/routes.ts` — Enhanced `GET /api/v1/admin/logs` (`logs:read`) with action/resource/admin filtering and field redaction.

---

## 2. Role & Permission Enforcement Summary

| Capability / Endpoint Group | Required Permission / Role | Server Isolation Rules |
|---|---|---|
| `GET /admin/dashboard/summary` | `dashboard:view` | KPIs sliced per role permissions (`orders:read`, `inventory:read`, `preorders:read`, `collections:read`); financial costs & gross profit restricted strictly to `OWNER` (`analytics:financial_details`) and `null` when COGS/expenses incomplete |
| `GET/POST/PATCH /admin/products*`, `/categories*`, `/variants*`, `/images*` | `products:read` / `products:write` | `costPriceInr` omitted from reads and rejected (`403`) on writes unless caller holds `products:cost_read` (`OWNER`) |
| `POST /admin/media/upload-signature` | `products:write \| collections:write \| homepage:write` | Signs short-lived Cloudinary parameters server-side; zero `CLOUDINARY_API_SECRET` exposure |
| `GET/PATCH /admin/inventory*` | `inventory:read` / `inventory:write` | Never exposes product cost/margin; negative stock & missing reason rejected; actor identity derived strictly from Admin session |
| `GET/PATCH/POST /admin/orders*` | `orders:read` / `orders:write` | Blocks manual `delivered` transition without courier webhook proof; `POST /orders/:id/refund` strictly restricted to `OWNER` role |
| `GET/POST /admin/shipments*`, `/admin/shipping/manifest` | `shipping:read` / `shipping:write` | Fails closed (`503`) if `integrations/shiprocket` is unconfigured; idempotent shipment creation |
| `GET/POST/PATCH /admin/collections*`, `/drops*` | `collections:read` / `collections:write` | Draft, archived, and future scheduled drops excluded from public `/catalog/collections` and `/catalog/drops` |
| `GET/POST/PATCH /admin/pre-orders*` | `preorders:read` / `preorders:write` | Strictly isolated from regular `product_variants.stock_qty` |
| `GET /admin/finance/overview`, `/sales-trends`, `/gst-summary` | `finance:read` (`CONTENT_STAFF` -> `403`) | Cost/expense/profit metrics set to `null` unless `analytics:financial_details` |
| `GET /admin/finance/products` | `finance:read` + `products:read` | `productCostInr` & `estimatedGrossProfitInr` forced `null` unless `products:cost_read` + `analytics:financial_details` (`INVENTORY_STAFF` never receives cost or customer PII) |
| `GET /admin/finance/orders` | `finance:read` + `orders:read` | `ORDER_STAFF` excluded from `/products`; `actualCourierExpenseInr` stripped unless `analytics:financial_details` |
| `GET/POST /admin/finance/expenses`, `GET /admin/finance/profit` | `analytics:financial_details` (`OWNER` only) | Fails `403` for `MANAGER`, `ORDER_STAFF`, `INVENTORY_STAFF`, `CONTENT_STAFF` |
| `GET /admin/finance/reports/export` | `finance:export` | Strips cost/profit columns for `MANAGER`; escapes spreadsheet formula chars; appends `admin_activity_logs` entry |
| `GET /admin/logs` | `logs:read` | Read-only append-only stream with `action`/`resourceType`/`adminId` filtering & redacted snapshots |

---

## 3. External Boundaries & Sadar Database Prerequisites

Runtime adapters throw explicit `503` errors when external providers or database tables/RPCs are unavailable:
- **Shiprocket (`ShippingProviderPort`)**: extended with `createShipment` and `verifyWebhookSignature` (`503 SHIPPING_CONFIGURATION_UNAVAILABLE` until wired to `integrations/shiprocket`).
- **Cashfree Refunds (`PaymentProviderPort`)**: extended with `initiateRefund` (`503 PAYMENT_SERVICE_UNAVAILABLE` / `PAYMENT_SERVICE_UNCONFIGURED` until live Cashfree refund integration is attached).
- **Cloudinary (`MediaStorageProviderPort`)**: reads `CLOUDINARY_*` server env vars (`503 MEDIA_STORAGE_UNCONFIGURED` when absent).
- **Supabase PostgreSQL Tables / RPCs needed in `supabase/`** before production cutover:
  - `categories`, extended `products`/`product_variants`/`product_images`, atomic `admin_adjust_variant_stock_atomic` RPC + append-only `stock_movements`
  - `shipments`, `order_refunds`, extended order delivery verification fields
  - `collections`, `drop_campaigns` (`launch_date_ist`, `end_date_ist`), `pre_order_campaigns`, `pre_order_customer_records`
  - `order_item_cost_snapshots`, `financial_expenses`, `credit_notes`, and IST reporting views
