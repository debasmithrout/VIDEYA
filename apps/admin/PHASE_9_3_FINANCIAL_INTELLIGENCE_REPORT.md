# VIDEYA — PHASE 9.3 FINANCIAL INTELLIGENCE CENTER REPORT

## 1. Executive Summary

- Redesigned **Analytics** (`/analytics`) and **Selling & GST Count** (`/selling-gst`) into a unified Phase 9.1/9.2 light-theme Financial Intelligence Center (`#F5F7FA` canvas, `#FFFFFF` cards `12px` radius, `#101820` dark sidebar, `#0A84FF` accent, tabular INR figures, restrained transitions) without modifying backend calculations, database schemas, or statutory GST rules.
- Unified both `/analytics` and `/selling-gst` on the shared `/api/v1/admin/finance/*` service (`fetchSellingGstDashboard`), ensuring consistent figures, strict null/unavailable safeguards, race-safe request sequencing, and RBAC scoping (`analytics:read`, `analytics:financial_details`, `products:cost_read`, `finance:read`, `finance:export`, `orders:read`, `products:read`).
- Added an interactive SVG/keyboard-accessible `RevenuePerformanceChart`, category/product contribution breakdowns, payment status/COD collection distinction panels, CGST/SGST/IGST composition donut chart, PII-redacted GST tax transaction ledger with search/filter/sort/pagination, and formula-injection-protected CSV exports.
- Verified with `tsc --noEmit` (`0` errors), `27/27` passing automated tests, production Vite build, `320px`–`1920px` Playwright responsive verification (`0` horizontal overflow across all tested routes), intercepted live-API states (`loading`, `503`, `403`, `CONTENT_STAFF` RBAC), and 19 BEFORE/AFTER screenshots under `apps/admin/docs/phase9-3/`.

**Outcome Classifications:**
- **IMPLEMENTED & VERIFIED (Static + Dev Fixtures + Route Mocks):** `AnalyticsPage`, `AnalyticsBreakdownPanels`, `RevenuePerformanceChart`, `SellingGstPage`, `SellingGstSections`, `SellingGstLedgerModal`, `SellingGstCharts`, `financeDisplayHelpers`, `SectionCard` `min-w-0` responsive fix in `AdminPrimitives.tsx`, and `tests/phase93FinanceIntelligence.test.tsx`.
- **VERIFIED (Intercepted Live API Mode on `127.0.0.1:5174`):** Slow loading shimmer, `503` unavailable retry cards without fixture fallback, empty periods, and fail-closed RBAC (`CONTENT_STAFF` `Restricted Section` / `403`).
- **NOT TESTED:** Live round-trip queries against a running Express + Supabase instance (`http://localhost:5000`), live server CSV download stream (`/admin/finance/reports/export`), and live `POST /admin/finance/expenses` expense persistence were not exercised against an active backend server.
- **DEFERRED / OUT OF SCOPE:** Customers CRM, VIP/Loyalty, Discounts, Reviews, Returns, Shipping, Staff, Settings, and server-side GST state-map aggregation / HSN breakdown tables (pending backend fields).

---

## 2. Starting Commit & Git Baseline

- **Repository:** `https://github.com/debasmithrout/VIDEYA.git`
- **Branch:** `feature/fe-stylish-3d-winterwear`
- **Starting Commit (Phase 9.2 Verified Baseline):** `bf74084b97acd1b13e8ce092b7a1acc66ee9fb39`

---

## 3. Design Implementation

- Reused Phase 9.1/9.2 tokens from `src/styles/tokens.css` and `src/index.css`: Canvas `#F5F7FA`, Cards `#FFFFFF`, Dark Sidebar `#101820`, Electric Blue `#0A84FF`, Positive `#16A34A`, Attention `#D97706`, Negative `#DC2626`, Muted Ink `#64748B`, Borders `#E2E8F0`.
- Applied `.tabular-nums` across all INR KPI values, table columns, and SVG tooltip strips.
- Fixed an inherited `320px` flex/grid expansion issue on `SectionCard` (`AdminPrimitives.tsx`) by adding `min-w-0` on cards/header wrappers and `min-w-0 max-w-full sm:shrink-0` on card action containers so narrow viewports wrap pill groups cleanly without clipping or horizontal overflow.

---

## 4. Analytics Module Changes (`src/pages/AnalyticsPage.tsx`)

- Replaced legacy fixture-only view (and empty live placeholder) with live-ready `fetchSellingGstDashboard` integration plus race-safe request cancellation (`requestSeqRef`).
- **Header & Date Controls:** Displays active reporting period label, 8 date presets (`Today`, `Yesterday`, `Last 7 Days`, `Last 30 Days`, `This Month`, `Last Month`, `This Year`, `Custom Range` with `endDateIst >= startDateIst` validation), `Open Selling & GST` link, `finance:export`-guarded `Export Loaded CSV`, and `Refresh` button.
- **KPI Strip (6 Cards):** `Gross Sales`, `Net Revenue (Not Profit)`, `Loaded Orders`, `Loaded Avg Order Value` (divides strictly by loaded order rows when `> 0`), `Gross Profit (Est.)`, and `Gross Margin %` (computed strictly when `canSeeFinancialDetails && profitWaterfall.calculable`). Period delta pills render only when `overview.deltasPercent.*` is non-null.
- **Interactive Revenue Chart (`RevenuePerformanceChart.tsx`):** SVG area + comparison line chart with metric toggle (`Revenue & Sales`, `GST Collected`, OWNER-only `Est. Profit`), granularity tabs (`Daily`, `Weekly`, `Monthly`, `Yearly`), INR Y-axis ticks, hover + keyboard-focusable point buttons, screen-reader summary, loading skeleton, and empty/error states.
- **Breakdowns (`AnalyticsBreakdownPanels.tsx`):** Profitability & Margin Reality bar comparison, Top & Lowest Net Sales Product Performance table (with `MediaThumb` fallbacks and `/products?q=...` links), Category Contribution bars + margin %. Payment Performance (`Paid`, `Pending/Uncollected`, `Failed/Refunded`, `Prepaid` vs `COD Collected/Placed`) never treats pending COD as collected cash. Returns & Credit Note Reversals panel links cleanly to `/returns`.

---

## 5. Selling & GST Module Changes (`src/pages/SellingGstPage.tsx`)

- Decomposed into `SellingGstPage.tsx`, `SellingGstSections.tsx`, `SellingGstLedgerModal.tsx`, and redesigned `SellingGstCharts.tsx` while preserving all Phase 4 `data-testid` hooks and calculations.
- Added workspace filter chips (`All Sections`, `Summary & Costs`, `GST & Charts`, `Transaction Ledger`) alongside the 8 IST date presets.
- Upgraded `SellingGstCharts.tsx` to include a **CGST / SGST / IGST Split** SVG donut chart + **Intra-State vs Inter-State (%)** ratio alongside Sales Velocity, Margin Reality, GST Collected Trend, Fee Collections, Discounts & Refunds, Product Mix, Category Share, and Payment Channels.
- Added search, payment status filter, sort, and pagination (`PaginationBar`) to the Financial Transaction & GST Tax Ledger while redacting raw customer names/emails from both the ledger table and client CSV exports (linking `#orderNumber` safely via `SellingGstLedgerModal` -> `/orders?q=...`).

---

## 6. Available Financial Metrics & Source Fields

- **Overview Metrics (`FinanceOverviewMetrics`):** `grossProductSalesInr`, `totalDiscountsInr`, `netProductSalesInr`, `deliveryFeesCollectedInr`, `packagingFeesCollectedInr`, `otherCustomerChargesInr`, `totalGstInr`, `totalRefundsInr`, `netRevenueInr`, `totalExpensesInr`, `estimatedProfitInr`, `deltasPercent`.
- **GST Fields (`GstSummarySection`):** `available`, `statusBanner`, `totalTaxableValueInr`, `cgstInr`, `sgstInr`, `igstInr`, `totalGstCollectedInr`, `gstOnRefundsCreditNotesInr`, `netGstLiabilityEstimateInr`, `periodBreakdown[]`.
- **Profit Waterfall & Expenses (`ProfitWaterfallSection`, `ExpenseLineRecord`):** `netSalesInr`, `cogsInr`, `grossProfitInr`, `operatingCollectionsInr`, `recordedOperatingExpensesInr`, `estimatedOperatingProfitInr`, per-category recorded expenses.
- **Lineage Rows:** `productRows[]` (SKU, units, gross, discounts, net, GST, conditional COGS & gross profit, `returnQty`) and `orderRows[]` (`orderNumber`, `orderDateIst`, amounts, fees, taxable, CGST/SGST/IGST, refunds, `finalOrderValueInr`, `paymentStatus`, `paymentMethod`, conditional `actualCourierExpenseInr`).

---

## 7. Metric Definitions & Reporting Scopes

- **Gross Product Sales:** Merchandise selling price before discounts and refunds.
- **Net Product Sales:** Gross product sales minus discounts (`product + coupon`).
- **Net Revenue (Not Profit):** Collections after discounts and refunds (`netProductSales + customer fees - refunds`), strictly distinct from profit.
- **Gross Profit (Est.) / Estimated Operating Profit:** Calculated strictly from backend/snapshot COGS (`calculable: true`); refused (`Unavailable` / `INSUFFICIENT DATA`) whenever COGS or required OpEx records are `null`. Never claimed as statutory net accounting profit.
- **GST Collected vs Net Reconciliation Estimate:** `cgst + sgst + igst` collected on invoices; displayed separately from customer profit and labeled non-filing (`"Non-Filing Reconciliation"`).

---

## 8. Financial Authorization Matrix

| Role | `/analytics` (`analytics:read`) | `/selling-gst` (`finance:read`) | Cost / COGS / Profit | Exports (`finance:export`) | Ledger PII |
| --- | --- | --- | --- | --- | --- |
| **OWNER** | Full Access | Full Access | Full Access | Allowed (with COGS) | Redacted in GST Table/CSV |
| **MANAGER** | Metrics Only | Sales & GST Only | Restricted (`OWNER ONLY`) | Allowed (`RESTRICTED` COGS) | Redacted |
| **ORDER_STAFF** | Blocked (`403` / Hidden) | Orders Financial Ledger Only | Restricted | Blocked | Redacted |
| **INVENTORY_STAFF** | Blocked (`403` / Hidden) | Sales & SKU Summary Only | Restricted | Blocked | Orders Ledger Blocked |
| **CONTENT_STAFF** | Blocked (`403` / Hidden) | Blocked (`403` / Hidden) | Restricted | Blocked | Blocked |

*(Note: Backend `/api/v1/admin/finance/*` enforces HTTP `401` / `403` independently via `admin_staff.role`; `AdminAuthContext` strips client requests/renders identically via `hasPermission`.)*

---

## 9. Charts & Reporting Filters

- **Date Presets:** `Today`, `Yesterday`, `Last 7 Days`, `Last 30 Days`, `This Month`, `Last Month`, `This Year`, `Custom Range` (`Asia/Kolkata` IST).
- **Interactive Charts:** Area/line Revenue & Sales chart (metric + granularity tabs), Revenue vs Expenses vs Profit bars, CGST/SGST/IGST SVG Donut, GST Trend bars, Delivery vs Packaging Fee bars, Discounts vs Refund bars, Product/Category bars, Payment Channel bars. All interactive bars/points support keyboard focus (`Tab` / `Enter`) and screen-reader labels.
- **Table Controls:** Search, Category filter, Payment Status filter, Sort controls, and client-side `PaginationBar` (`10 / 20 / 50` rows).

---

## 10. Export Functionality

- Exports implemented via `downloadCsvWithMetadata` (prepending metadata headers, period bounds, currency INR, non-statutory disclaimer, and spreadsheet formula-injection sanitization blocking `=`, `+`, `-`, `@`, `\t`, `\r` via `escapeCsvFormulaSafe` / `escapeCsvCell`).
- Live mode retains `Server CSV` calling `GET /api/v1/admin/finance/reports/export` (`exportAdminFinanceReportCsv`).
- Gated strictly by `finance:export`; `COGS` & `Estimated Profit` columns are omitted/masked for non-authorized roles. Loaded-table CSVs clearly label `"Export Loaded Records"`.

---

## 11. Automated Tests

- Ran `npm run typecheck` (`tsc --noEmit`): **PASS** (`0` errors).
- Ran `npm test`: **PASS (`27/27`)**, `0` failures, `0` skipped:
  - Preserved all `23` existing suites (`v1ScopeAlignment`, `phase91CommandCenter`, `phase92CommerceModules`, `phase6AdminReturns`, `phase567Admin`, `backendAlignmentAdmin`).
  - Added `4` new test suites in `tests/phase93FinanceIntelligence.test.tsx` covering INR formatting, zero-division guard, custom date validation, `null` vs `0` profit/GST guards, COD collected vs uncollected separation, ledger filter/sort, chart SSR states, formula-injection escaping, and live `503` rejection without fixture fallback.

---

## 12. Browser QA (Playwright)

- **Viewports Tested (`127.0.0.1:5175`, QA Fixture Mode):** `320x640`, `390x844`, `768x1024`, `1024x768`, `1440x900`, `1920x1080` across `/analytics`, `/selling-gst`, `/orders`, `/products`, `/inventory`, and `/` — **0 horizontal overflow (`scrollW === clientW`)** on every tested viewport and route (`0` JS runtime console/page errors).
- **Interactive & Intercepted Live Tests (`127.0.0.1:5174`):** Verified chart metric/granularity toggles, custom date error guard, CSV download triggers (`videya-analytics`, `videya-gst-summary`), order modal open/Escape close, PII omission in GST table, delayed loading skeleton, `503` unavailable retry UI, and `CONTENT_STAFF` `Restricted Section` fail-closed state.

---

## 13. Performance & Bundle Comparison

| Metric | Phase 9.2 Baseline | Phase 9.3 Final (`npm run build`) | Delta |
| --- | --- | --- | --- |
| Modules Transformed | `1642` | `1647` | `+5` |
| Entry CSS (Raw / Gzip) | `46.91 kB` / `8.74 kB` | `47.51 kB` / `8.86 kB` | `+0.60 kB` / `+0.12 kB` |
| Entry JS (Raw / Gzip) | `747.50 kB` / `180.33 kB` | `789.12 kB` / `190.91 kB` | `+41.62 kB` / `+10.58 kB` |
| External Charting Deps Added | `0` | `0` | `0` (Pure SVG + React) |

---

## 14. Screenshot Inventory (`apps/admin/docs/phase9-3/`)

- **Before (`5`):** `before-desktop-analytics.png`, `before-desktop-selling-gst.png`, `before-desktop-selling-gst-charts.png`, `before-mobile-analytics.png`, `before-mobile-selling-gst.png`.
- **After (`14`):** `after-desktop-analytics.png`, `after-desktop-analytics-revenue-chart.png`, `after-desktop-analytics-profitability.png`, `after-desktop-analytics-products-payments.png`, `after-desktop-selling-gst.png`, `after-desktop-selling-gst-overview.png`, `after-desktop-selling-gst-charts.png`, `after-desktop-selling-gst-ledger.png`, `after-mobile-analytics.png`, `after-mobile-selling-gst.png`, `after-state-loading.png`, `after-state-empty.png`, `after-state-unavailable.png`, `after-state-restricted.png`.

---

## 15. Complete Changed-File Inventory (`apps/admin/**` ONLY)

- **Modified (`4`):** `src/components/common/AdminPrimitives.tsx`, `src/components/finance/SellingGstCharts.tsx`, `src/pages/AnalyticsPage.tsx`, `src/pages/SellingGstPage.tsx`.
- **Created (`8` modules/docs + `19` screenshots):** `src/components/finance/financeDisplayHelpers.ts`, `src/components/finance/RevenuePerformanceChart.tsx`, `src/components/finance/AnalyticsBreakdownPanels.tsx`, `src/components/finance/SellingGstSections.tsx`, `src/components/finance/SellingGstLedgerModal.tsx`, `tests/phase93FinanceIntelligence.test.tsx`, `PHASE_9_3_FINANCIAL_INTELLIGENCE_REPORT.md`, `docs/phase9-3/*.png`.

---

## 16. Missing Backend Financial Fields

- State-wise (`placeOfSupplyState`), HSN/SAC tax-rate slab summary (`gstRateSlab`), and server-side global pagination cursor metadata (`totalCount`, `nextCursor`) are not yet present in `SellingGstDashboardData`; accordingly, client charts avoid fabricating state maps or HSN/slab tables.
- Live `/admin/finance/*` responses return `paymentMethods: []` until Cashfree gateway-method aggregates are exposed; `AnalyticsPaymentReturnsPanel` therefore scopes payment status breakdowns transparently to loaded `orderRows`.

---

## 17. Database-Dependent Limitations

- Accurate `COGS` (`order_item_cost_snapshots`), verified GST (`invoices`, `gst_tax_breakdowns`, `credit_notes`), and actual business OpEx (`financial_expenses`) depend on live PostgreSQL/Supabase aggregation (`AT TIME ZONE 'Asia/Kolkata'`). Fixture mode scenarios (`complete`, `partial_missing_cogs`, `gst_pending`, `empty`, `api_offline`) validate UI behavior only and are **not accounting proof**.

---

## 18. Existing Unresolved Issues

- Phase 9.2 noted a `369px` width overflow at `320px` on Dashboard (`/`). Adding `min-w-0` responsive containment to `SectionCard` in `AdminPrimitives.tsx` during Phase 9.3 brought `/` to `scrollW: 320` (`overflow: false`) in Playwright QA without modifying `DashboardPage.tsx`.

---

## 19. Read-Only `origin/testing` Conflict Assessment

- `git diff --stat origin/testing..HEAD` confirmed `origin/testing` had zero competing modifications on `AnalyticsPage.tsx`, `SellingGstPage.tsx`, `SellingGstCharts.tsx`, `sellingGstService.ts`, `sellingGst.ts`, or `sellingGstFixtures.ts`. `AdminPrimitives.tsx` now includes the non-breaking `min-w-0` wrapper refinement on `SectionCard`.

---

## 20. Next Phase Recommendation

- Proceed cleanly to **Phase 9.4** (or Staging Live Backend Financial E2E against `http://localhost:5000` + PostgreSQL GST/cost tables) once Vishal approves Phase 9.3 visuals.
