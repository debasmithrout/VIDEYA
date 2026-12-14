# VIDEYA Admin Panel — Backend API Contract Requirements

**Owner Handoff:** Backend Engineering (`backend/*`, `services/python/*`)  
**Client App:** `apps/admin` (`/api/v1/admin/*`)  
**Envelope Standard (per `docs/API_CONTRACTS.md`):**
```json
{
  "success": true,
  "data": {},
  "error": null
}
```
Error payload:
```json
{
  "success": false,
  "data": null,
  "error": {
    "code": "FORBIDDEN_ROLE | VALIDATION_ERROR | INSUFFICIENT_STOCK | NOT_FOUND",
    "message": "Human-readable message",
    "details": {}
  }
}
```

---

## 1. Authentication & Authorization Enforcement Rules

- **Header:** `Authorization: Bearer <supabase_jwt>`
- Backend middleware must resolve admin identity (`admin_id`, `role`, `permissions[]`) from Supabase `admin_staff` table on every request.
- Frontend role switching in `AdminAuthContext.tsx` is a UI simulator only; backend MUST reject unauthorized mutations with HTTP `403 FORBIDDEN_ROLE`.

---

## 2. Endpoint Contracts by Admin Domain

### A. Dashboard & Financial Analytics (`OWNER` / `MANAGER` / `dashboard:view`)
- `GET /api/v1/admin/dashboard/summary?preset=today|7d|30d|month|custom&start=YYYY-MM-DD&end=YYYY-MM-DD`
  - Returns: `kpis` (orders counts, customer count, low/out-of-stock product counts, active pre-orders, upcoming drops, returns count), `trends[]`, `bestSelling[]`, `lowStockAlerts[]`.
  - Financial fields (`productCostInr`, `shippingCostInr`, `otherExpensesInr`, `estimatedGrossProfitInr`) MUST be `null` when COGS or shipping expense rows are incomplete AND stripped/omitted unless caller has `OWNER` (`analytics:financial_details`) permission.

### B. Products & Cost Pricing (`products:read`, `products:write`, `products:cost_read`)
- `GET /api/v1/admin/products` — Returns canonical `prod-vdy-*` products and variant arrays. Must omit `costPriceInr` unless `OWNER`.
- `POST /api/v1/admin/products` — Validates `name`, unique `skuPrefix`, `regularPriceInr > 0`, optional `salePriceInr < regularPriceInr`, minimum 1 variant (`XXS–XXXL`), optional Cloudinary / GLB URLs.
- `PATCH /api/v1/admin/products/:id` — Updates metadata/status (`published | draft | archived`) and writes an `activity_logs` record.
- `POST /api/v1/admin/products/:id/duplicate` — Clones as `draft` with zeroed variant stock.

### C. Size-Wise Inventory (`inventory:read`, `inventory:write`)
- `PATCH /api/v1/admin/inventory/variants/:variantId`
  - Request: `{ newQty: number, lowStockThreshold: number, reason: string }` (`newQty >= 0`, `reason` non-empty mandatory).
  - Server derives `admin_id`, `admin_name`, `admin_role` strictly from verified JWT (never from request body) and atomically inserts `stock_movements` + `activity_logs`.
- `GET /api/v1/admin/inventory/movements` — Returns chronological movement history.

### D. Orders, Refunds & Shiprocket Shipping (`orders:read`, `orders:write`, `shipping:read`, `shipping:write`)
- `GET /api/v1/admin/orders?status=&search=`
- `PATCH /api/v1/admin/orders/:id/status`
  - Request: `{ nextStatus: OrderStatus, note?: string }`
  - Enforces valid state transitions (`pending -> confirmed -> processing -> ready_for_dispatch -> shipped -> delivered`).
- `POST /api/v1/admin/orders/:id/refund` (`OWNER` permission required) — Integrates strictly with Cashfree refund API (`integrations/cashfree`).
- `POST /api/v1/admin/shipping/manifest` — Calls Shiprocket (`integrations/shiprocket`) to generate AWB + tracking URL; never fabricated client-side.

### E. Pre-Orders (`preorders:read`, `preorders:write`)
- `GET /api/v1/admin/pre-orders` & `GET /api/v1/admin/pre-orders/:id/customers`
- `POST /api/v1/admin/pre-orders` / `PATCH /api/v1/admin/pre-orders/:id`
  - Supports 8 states: `Draft`, `Scheduled`, `Open`, `Sold Out`, `Closed`, `Fulfillment`, `Completed`, `Cancelled`.
  - Validates `closeDateIst > openDateIst` in `Asia/Kolkata`.
  - Pre-order allocations (`maxQuantityLimit`, `reservedQty`) must remain strictly isolated from `product_variants.stock_qty`.

### F. Collections & Drop Scheduler (`collections:read`, `collections:write`)
- `GET /api/v1/admin/collections`, `POST /api/v1/admin/collections`, `PATCH /api/v1/admin/collections/:id`
- `GET /api/v1/admin/drops`, `POST /api/v1/admin/drops`, `PATCH /api/v1/admin/drops/:id`
  - Backend scheduler cron evaluates `launch_date_ist` before activating live storefront flags.

### G. Homepage Visual Editor (`homepage:read`, `homepage:write`)
- `GET /api/v1/admin/homepage/schema` — Returns draft + published `HomepageContentSchema` JSON.
- `PUT /api/v1/admin/homepage/draft` — Validates controlled schema structure without raw CSS/code injection.
- `POST /api/v1/admin/homepage/publish` — Promotes validated draft for customer `/api/v1/storefront/homepage` consumption.

### H. Customers, Discounts, Returns, Staff, Logs, Settings
- `GET /api/v1/admin/customers` — Strictly omits passwords, OTPs, auth secrets, payment tokens.
- `POST /api/v1/admin/discounts`, `PATCH /api/v1/admin/discounts/:id` — Storefront checkout validates coupons strictly server-side.
- `PATCH /api/v1/admin/returns/:id` — (`pending_review -> approved | rejected -> pickup_scheduled -> completed`).
- `GET /api/v1/admin/staff`, `PATCH /api/v1/admin/staff/:id` (`OWNER` only).
- `GET /api/v1/admin/logs` — Immutable append-only audit stream.
- `GET /api/v1/admin/settings`, `PUT /api/v1/admin/settings` (`OWNER` only; non-secret operational settings only).

---

## 3. External Integration Dependencies

1. **Supabase Auth & PostgreSQL RLS:** JWT role claim enforcement and row-level isolation.
2. **Cloudinary (`integrations/cloudinary`):** Signed admin upload signatures for product media, collection covers, and hero campaign photography (zero API secret in frontend).
3. **Cashfree (`integrations/cashfree`):** Payment verification status, settlement fee ingestion, and refund webhooks.
4. **Shiprocket (`integrations/shiprocket`):** Courier serviceability, AWB generation, reverse return pickups, and delivery scan webhooks.
