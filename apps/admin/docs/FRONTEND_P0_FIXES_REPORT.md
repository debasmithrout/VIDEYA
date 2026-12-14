# VIDEYA — Admin Frontend P0 Fixes Report

**Branch:** `feature/fe-stylish-3d-winterwear`  
**Owner:** Vishal (Frontend)  
**Scope:** Strictly `apps/admin/**` only (`0` backend, database, migration, or integration modifications).

---

## Fix C — Selling & GST Role-Based `403` Handling & Partial Failure Resilience

- **Original Defect:** `fetchSellingGstDashboard()` in `apps/admin/src/services/sellingGstService.ts` executed a single fail-fast `Promise.all` across all 7 finance endpoints (`/overview`, `/sales-trends`, `/gst-summary`, `/expenses`, `/products`, `/orders`, `/profit`). When any OWNER-restricted endpoint (`/expenses`, `/profit`) or scoped table endpoint returned `403 Forbidden` for `MANAGER`, `ORDER_STAFF`, or `INVENTORY_STAFF`, the entire `/selling-gst` dashboard rejected and crashed with no partial metrics shown. Error UI also failed to distinguish `401` expired sessions from `403` permission blocks, network unreachability, and `5xx` server errors.
- **Files Changed:**
  - `apps/admin/src/types/sellingGst.ts`
  - `apps/admin/src/services/sellingGstService.ts`
  - `apps/admin/src/pages/SellingGstPage.tsx`
- **Actual Implementation:**
  - Added typed `FinanceErrorCategory` (`'session_expired' | 'forbidden' | 'network' | 'server'`), `FinanceSectionStatus` (`'ok' | 'restricted' | 'unavailable'`), and `FinanceSectionAvailability` on `SellingGstDashboardData`.
  - Refactored `fetchSellingGstDashboard()` to separate core telemetry (`overview`, `sales-trends`, `gst-summary`) from role-gated endpoints (`/expenses`, `/profit`, `/products`, `/orders`) using `Promise.allSettled` and `FinanceRoleScope` permissions passed from `SellingGstPage`.
  - Added `classifyFinanceHttpError()` and `settledOrClassify()`:
    - **`401 Unauthorized`:** Throws `'session_expired'` immediately so UI prompts re-authentication (`Sign In Again`) instead of showing misleading network errors or retrying blindly.
    - **Overall Core `403`:** Renders explicit `'Role Permission Restricted (403)'`.
    - **Scoped `403` on `/expenses`, `/profit`, `/products`, `/orders`:** Never fails core dashboard KPIs and NEVER coerces restricted values to `0` — sets `totalExpensesInr: null`, `estimatedProfitInr: null`, `cogsInr: null`, `actualCourierExpenseInr: null`, `productCostInr: null`, marks `sectionStatus.<section> = { status: 'restricted', httpStatus: 403 }`, and renders explicit `OWNER ONLY` / restricted section notices in `SellingGstPage.tsx`.
    - **`0` / `408` vs `5xx`:** Distinguishes network unreachability (`network`) from HTTP `5xx` (`server`).
  - Kept `OWNER` behavior intact for both live API and Dev Preview fixtures while ensuring non-`OWNER` roles receive sanitized/restricted payloads without leaking unauthorized cost/profit figures.
- **Tests Executed & Results:**
  - `npm --prefix apps/admin run typecheck` (`tsc --noEmit`): **PASS** (Exit 0).
  - `npm --prefix apps/admin run build` (`tsc -b && vite build`): **PASS** (Exit 0 — `1618` modules transformed in `19.75s`).
  - Live headless Edge + CDP `Fetch.enable` verification (`verify_p0_fixes.mjs`): **PASS** (`12/12` suite checks, `0` runtime page errors, `0` console errors):
    - **OWNER (Dev Preview):** Full Profit Waterfall, Expenses table, Product table, and Order Ledger intact.
    - **MANAGER, ORDER_STAFF, INVENTORY_STAFF (Dev Preview):** Sales/allowed tables remain operational; restricted profit/expenses/tables cleanly hidden/marked `restricted` without crashing.
    - **Live Mocked HTTP `403` on `/expenses` & `/profit` (`MANAGER`):** Core revenue (`₹4,78,980`), GST (`₹51,000`), and product performance rows load cleanly alongside `expenses-restricted-notice` and `profit-restricted-notice` — zero crash banner.
    - **Live Mocked HTTP `401`:** Renders `finance-error-session_expired` (`Admin Session Expired / Unauthenticated (401)`).
    - **Live Mocked HTTP `500`:** Renders `finance-error-server` (`Financial Server Error (500)`).
  - *(Note: `apps/admin/package.json` does not define a separate Jest/Vitest `test` script.)*
- **Remaining Limitations:**
  - Credential transport (`credentials: 'include'` vs Bearer JWT) and finance server-side pagination envelope remain intentionally unchanged pending Dev contract confirmation.

---

## Pending Backend & Database Contract Decisions (For Dev & Sadar)

1. **Admin Auth Transport:** Align `ADMIN_API_CONTRACT_REQUIREMENTS.md` (`Authorization: Bearer <supabase_jwt>`) vs `ADMIN_AUTHENTICATION_HANDOFF.md` (`HttpOnly` cookies via `{ credentials: 'include' }`), plus centralized `401` expiration policy.
2. **`adminApiClient` HTTP `PUT` Method:** Decide whether `/api/v1/admin/homepage/draft` and `/api/v1/admin/settings` remain `PUT` (requiring `put()` in `adminApiClient.ts`) or standardize to `PATCH` before wiring fixture pages.
3. **Finance Server Pagination & Partial RBAC Payload:** Finalize response shape (`rows[]` + pagination meta) on `/admin/finance/products` and `/admin/finance/orders`, and confirm backend HTTP `403` behavior per role.
4. **Admin Inventory Cost & Dashboard Policy:** Confirm whether `INVENTORY_STAFF` should receive `products:cost_read` on `/finance/products` (`PHASE_4_SELLING_GST_BACKEND_HANDOFF.md`) vs `OWNER` only (`AdminAuthContext.tsx` / `ProductsPage.tsx`), and whether `CONTENT_STAFF` / `INVENTORY_STAFF` should see store revenue cards on `DashboardPage.tsx`.
5. **Reported Reviews Endpoint Contract:** Confirm whether `/reviews` uses filtered `GET /admin/reviews?reportedOnly=true` (current frontend) or dedicated `GET /admin/review-reports` (`PHASE_6_REVIEW_MANAGEMENT_BACKEND_HANDOFF.md`).
6. **Status Enums & Remaining 15 Fixture Pages:** Align `OrderStatus`, `PaymentStatus`, and Review `moderationStatus` with Supabase enums before integrating the remaining fixture-backed Admin pages.
