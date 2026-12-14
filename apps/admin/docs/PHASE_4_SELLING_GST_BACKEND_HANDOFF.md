# VIDEYA — PHASE 4 BACKEND & DATABASE HANDOFF
## Admin Panel: SELLING & GST COUNT (`/api/v1/admin/finance/*`)

**Target Owners:** Backend (`backend/*`, `services/python/*`) & Database/Integrations (`supabase/*`, `integrations/*`)  
**Client App:** `apps/admin/` (`src/pages/SellingGstPage.tsx`, `src/services/sellingGstService.ts`)  
**Standard Envelope (`docs/API_CONTRACTS.md`):** `{ "success": boolean, "data": T | null, "error": { "code", "message", "details"? } | null }`

---

## 1. Proposed Endpoint Inventory (All Pending Backend Deployment)

| Endpoint | HTTP | Purpose | RBAC Required |
|---|---|---|---|
| `/api/v1/admin/finance/overview` | `GET` | Top 10 overview cards + period deltas | `finance:read` (COGS/Expenses/Profit stripped unless `analytics:financial_details`) |
| `/api/v1/admin/finance/sales-trends` | `GET` | Daily, Weekly, Monthly, Yearly trend series | `finance:read` |
| `/api/v1/admin/finance/gst-summary` | `GET` | CGST, SGST, IGST, taxable value, credit notes | `finance:read` |
| `/api/v1/admin/finance/expenses` | `GET`, `POST` | COGS, Shiprocket courier, packaging material, MDR, OpEx | `analytics:financial_details` (`OWNER` Only) |
| `/api/v1/admin/finance/products` | `GET` | Paginated product sales & SKU margin rows | `finance:read` + `products:cost_read` for COGS |
| `/api/v1/admin/finance/orders` | `GET` | Paginated order-wise financial reconciliation ledger | `finance:read` + `orders:read` |
| `/api/v1/admin/finance/profit` | `GET` | Authoritative profit waterfall or `calculable: false` | `analytics:financial_details` (`OWNER` Only) |
| `/api/v1/admin/finance/reports/export` | `GET` | Signed server CSV/PDF financial export stream | `finance:export` + Audit Log |

---

## 2. Query Parameters, Timezone & Currency Rules

Every `/api/v1/admin/finance/*` route accepts:
- `preset=today|yesterday|7d|30d|this_month|last_month|this_year|custom`
- `start=YYYY-MM-DD`, `end=YYYY-MM-DD` (validated `end >= start`)
- `tz=Asia/Kolkata` (all day/week/month boundaries computed in **IST UTC+05:30**!)
- Pagination & sorting where applicable: `page`, `limit`, `search`, `category`, `sort`.
- **Currency:** Indian Rupees (`INR`), integer or numeric(12,2) stored safely in PostgreSQL without floating-point rounding drift.

---

## 3. Financial Aggregation & Accounting Specifications

### 3.1 GST Calculation & Credit Notes (`/api/v1/admin/finance/gst-summary`)
- Aggregate strictly from committed `invoices`, `gst_tax_breakdowns`, and `credit_notes` tables — NEVER compute GST on-the-fly from guessed global tax percentages.
- Separate intra-state (`cgst_inr + sgst_inr`) from inter-state (`igst_inr`).
- Deduct verified GST reversals from `credit_notes` (`gstOnRefundsCreditNotesInr`) to arrive at `netGstLiabilityEstimateInr`.
- If invoice/tax tables contain unverified/missing GST rows for the range, return `{ "available": false, "statusBanner": "GST DATA PENDING BACKEND", ... }` so Admin UI displays `GST DATA PENDING BACKEND`.

### 3.2 Cost Separation Rules (Strict Isolation)
1. **Customer Collections:**
   - `delivery_fees_collected_inr` (`orders.delivery_fee_inr`)
   - `packaging_fees_collected_inr` (`orders.packaging_fee_inr`)
   - Never recorded or subtracted as business expenses.
2. **Actual Business Expenses (`/api/v1/admin/finance/expenses`):**
   - **COGS:** Sum of immutable `order_item_cost_snapshots.unit_cost_inr * qty` (falls back to `null` if any sold SKU lacks recorded `cost_price_inr`!).
   - **Actual Courier Charges:** Reconciled from Shiprocket freight billing webhooks/CSV (`financial_expenses` where category = `'courier_shiprocket'`).
   - **Packaging Material:** Warehouse procurement ledger.
   - **Payment Gateway MDR:** Cashfree settlement fees (`financial_expenses` synced from Cashfree settlements).
   - **Marketing, Return Pickups, Refund Handling, Operating Overhead:** Explicit `financial_expenses` rows with `source` and `recording_status` (`Recorded | Partial | Pending Reconciliation`).

### 3.3 Missing-Data Guard & Profit Formula (`/api/v1/admin/finance/profit`)
- Formulas:
  - `netSalesInr = productSales - discounts - approvedReturnsSalesValue`
  - `grossProfitInr = netSalesInr - cogsInr` (ONLY when COGS exists for 100% of net sold units)
  - `estimatedOperatingProfitInr = grossProfitInr + customerFeeCollections - recordedOperatingExpensesInr`
- **Mandatory Null Handling:** If COGS OR Shiprocket freight OR gateway fees are incomplete (`null`) for the queried window, backend MUST return `calculable: false`, `cogsInr: null`, `estimatedOperatingProfitInr: null` with `reasonIfUnavailable` — NEVER replace missing costs with `0`!

---

## 4. Security, RBAC & Audit Logging

1. Middleware resolves verified Admin JWT -> `admin_staff.role` on EVERY `/api/v1/admin/finance/*` request.
2. **Strict Role Scoping (Never trust client UI tabs):**
   - `OWNER`: Unredacted access to all metrics, COGS, expenses, profit waterfall, and exports.
   - `MANAGER`: Can access sales collections & revenue totals; `cogsInr`, `productCostInr`, `totalExpensesInr`, and `estimatedOperatingProfitInr` MUST be stripped (`null`/omitted) unless explicitly granted `analytics:financial_details`.
   - `ORDER_STAFF`: Access scoped to `/finance/orders` & customer collections; COGS/Expenses/Profit stripped (`403` on `/expenses` & `/profit`).
   - `INVENTORY_STAFF`: Access scoped to `/finance/products` units/inventory cost context (no customer PII, no Cashfree settlement details).
   - `CONTENT_STAFF`: **HTTP `403 FORBIDDEN_ROLE`** across ALL `/api/v1/admin/finance/*` routes.
3. **Immutable Audit Log:** Every call to `/finance/reports/export` and every write to `financial_expenses` MUST insert a row into `admin_activity_logs` (`actor_id`, `role`, `action`, `preset`, `date_range`, `timestamp_ist`).

---

## 5. Required Database Tables (`supabase/*`)

- `order_item_cost_snapshots` (`order_item_id FK`, `sku`, `unit_cost_inr`, `recorded_at`)
- `financial_expenses` (`id`, `expense_date_ist`, `category`: `'courier_shiprocket'|'packaging_material'|'cashfree_mdr'|'marketing'|'return_pickup'|'refund_handling'|'operating'|'other'`, `amount_inr`, `source`, `recording_status`, `reference_id`, `created_by`)
- `credit_notes` (`id`, `credit_note_number`, `order_id FK`, `return_id FK`, `taxable_reversal_inr`, `cgst_reversal_inr`, `sgst_reversal_inr`, `igst_reversal_inr`, `issued_at`)
- Database views/RPC functions keyed strictly in `Asia/Kolkata` timezone (`AT TIME ZONE 'Asia/Kolkata'`).
