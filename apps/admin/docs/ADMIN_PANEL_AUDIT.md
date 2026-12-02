# VIDEYA — Admin Panel Project Audit (`apps/admin`)

**Audit Date:** 2026-12-02  
**Repository:** `C:\Users\visha\VIDEYA`  
**Active Git Branch:** `feature/fe-stylish-3d-winterwear` (tracking `origin/feature/fe-stylish-3d-winterwear` @ `a342708`)  
**Scope Boundary:** Strict Admin Isolation (`apps/admin/` only). All documentation and code deliverables reside strictly under `apps/admin/` per Final Authorization Rule.

---

## 1. Repository & Stack Inspection

### Existing Application & Service Directories
| Directory | Status Observed | Key Findings |
| :--- | :--- | :--- |
| `apps/admin/` | **Empty scaffold** (`.gitkeep` only) | No `package.json`, `vite.config.ts`, `tsconfig.json`, routes, auth, components, or styles exist yet. Must be initialized cleanly on VIDEYA's frontend stack. |
| `apps/customer/` | **Active Production-Ready Vite + React Storefront** | React `18.3.1`, Vite `6.x`, TypeScript `5.6.x`, Tailwind CSS `3.4.x`, `react-router-dom` `6.28.1`, `lucide-react` `0.469.0`, `three` `0.187.0`. Uses VIDEYA three-color system (`#D8E2EB` Ice Blue, `#134371` Deep Blue, `#DB0D75` Fuchsia) and `Space Grotesk` + `Inter` + `JetBrains Mono`. |
| `backend/` | **Scaffold only** (`.gitkeep` files under `src/config`, `middleware`, `modules`, `routes`, `services`, `utils`, `tests`) | No Node/Express endpoints implemented yet. Default API base URL documented in `apps/customer/src/lib/apiClient.ts` is `http://localhost:5000/api/v1`. |
| `services/python/` | **Scaffold only** (`.gitkeep` only) | Expected URL `http://localhost:8000` per `.env.example`. |
| `supabase/` | **Scaffold only** (`.gitkeep` under `migrations`, `schemas`, `seed`) | PostgreSQL with mandatory Row Level Security (RLS) per `docs/SECURITY.md`. |
| `integrations/` | **Scaffold only** (`.gitkeep` under `cashfree`, `cloudinary`, `notifications`, `shiprocket`) | Third-party SDK connectors not yet populated. |
| `docs/` | **Architectural Governance Skeletons** | `ARCHITECTURE.md` confirms ownership (`apps/*` Vishal, `backend/*` Dev, `supabase/*` & `integrations/*` Sadar). `API_CONTRACTS.md` mandates `/api/v1/...` with `{ success, data, error }` response envelopes. `DATABASE_SCHEMA.md` is an empty outline. |

---

## 2. Git Branch, Working Tree & Customer Push Status

- **Branch:** `feature/fe-stylish-3d-winterwear` at commit `a342708` (`website update`, preceding `97f7eeb`).
- **Remote Sync Check:** Latest customer frontend edits from the preceding UI fix task are **uncommitted and unpushed** in the working tree:
  - Modified: `apps/customer/src/components/home/DealsPedestalStrip.tsx`, `apps/customer/src/components/home/HeroBannerBand.tsx`, `audit_screenshots/tasks-01..05.png`
  - Untracked: `VIDEYA_TWO_UI_FIXES_REPORT.md` (and pre-existing `test_screenshot.png`)
- **Boundary Compliance:** Per Strict File-Change Restriction Rules 7–9, these pre-existing customer changes will **never** be modified, reverted, or staged in admin milestone commits. Every admin commit stages only `apps/admin/`.

---

## 3. Customer Storefront Contracts & Reuse Alignment (`apps/customer`)

Inspected directly in `apps/customer/src/types/catalog.ts`, `apps/customer/src/data/catalogFixtures.ts`, and `apps/customer/src/styles/tokens.css`:

- **Product IDs & Prefixes:** 16 canonical products (`prod-vdy-01` through `prod-vdy-16`, SKUs `VDY-TL-01` through `VDY-KN-16`, priced in integer INR `price_inr` / `compare_at_price_inr`).
- **Garment Categories (`GarmentCategory`):** `'tailoring' | 'streetwear' | 'outerwear' | 'trousers' | 'knitwear' | 'dresses' | 'accessories'`.
- **Standard Size Scale (`GarmentSize`):** `'XXS' | 'XS' | 'S' | 'M' | 'L' | 'XL' | 'XXL' | 'XXXL'`.
- **3D & Media Spec (`Product3DAssetSpec`):** Supports front image, back/detail image, gallery URLs, video URL, optional `model3DUrl` (`.glb`/`.gltf`), and material/fabric presets.
- **Approved Visual System:** Ice Blue `#D8E2EB` (`--color-ice-blue`), Deep Blue `#134371` (`--color-deep-blue`), Fuchsia `#DB0D75` (`--color-fuchsia`), crisp architectural borders (`1px–2px` radius), and Space Grotesk / Inter / JetBrains Mono typography.
- **API Envelope Standard:** `{ success: boolean, data: T, error: { code, message, details? } | null, meta?: { page, limit, total, total_pages } }`.

---

## 4. Gap Analysis & Missing Functionality

1. **Application Bootstrap:** `apps/admin` requires full React + Vite + TypeScript + Tailwind setup (dev server configured on port `5174` to avoid colliding with `apps/customer` on `5173`).
2. **RBAC & Auth Boundary:** Need explicit role model (`OWNER`, `MANAGER`, `INVENTORY_STAFF`, `ORDER_STAFF`, `CONTENT_STAFF`) with UI permission gating, session context, and a clearly marked development role-switcher adapter (frontend gating only; real enforcement delegated to backend JWT + Supabase RLS).
3. **15 Required Operational Sections:** All 15 sections (Dashboard, Orders, Products, Inventory, Pre-Orders, Collections & Drops, Homepage Editor, Customers, Discounts & Promotions, Shipping, Returns & Exchanges, Analytics & Profit, Staff & Roles, Activity Logs, Settings) must be built with real interactive state, validation, search/filters, empty/loading/error/success states, and strict isolation between dev fixture adapters and production API contracts.
4. **Honest Financials & Operations:**
   - Dashboard & Analytics must distinguish gross sales vs net revenue vs estimated profit (never treating revenue as profit, and explicitly marking missing COGS/expense inputs).
   - Pre-Orders must support all 8 operational states (`Draft`, `Scheduled`, `Open`, `Sold Out`, `Closed`, `Fulfillment`, `Completed`, `Cancelled`) separately from ready stock.
   - Homepage Visual Editor must edit a typed backend-servable JSON draft/published schema matching the customer storefront without editing customer source files.
   - Orders, Refunds, Cashfree payments, and Shiprocket actions must use typed contract requests and never fabricate fake payment approvals or tracking numbers.

---

## 5. Implementation Milestone Plan (Inside `apps/admin/`)

1. **Milestone 1:** Bootstrap `apps/admin` stack (`package.json`, Vite `5174`, Tailwind, TS, three-color tokens), typed API/fixture adapter layer, RBAC context, collapsible 15-section layout + topbar + breadcrumbs + search + notifications, and complete **Dashboard** page.
2. **Milestone 2:** **Products** list & full editor form (Basic, Pricing + restricted Cost, Media/GLB, Specs, Variants), plus size-wise **Inventory** management with attributable adjustment reasons, threshold alerts, movement log, and size sales analysis.
3. **Milestone 3:** **Orders** list/detail + timeline + API-backed action guards, **Customers** profile/spending/order history (no exposed secrets), **Shipping** (Shiprocket workflow), and **Returns & Exchanges**.
4. **Milestone 4:** **Pre-Orders** (all 8 states, separated inventory reservation, dates in IST, dispatch tracking), **Collections & Drops** scheduler (IST scheduling, launch/end dates, preview), and **Homepage Visual Editor** (controlled schema matching customer bands, desktop/mobile preview, draft/publish).
5. **Milestone 5:** **Discounts & Promotions** (condition preview), **Analytics & Profit** (explicit revenue/cost breakdown), **Staff & Roles**, **Activity Logs**, and **Settings**.
6. **Milestone 6:** Write `apps/admin/docs/ADMIN_API_CONTRACT_REQUIREMENTS.md`, `apps/admin/docs/ADMIN_DATABASE_HANDOFF_REQUIREMENTS.md`, and `apps/admin/docs/ADMIN_PANEL_COMPLETION_REPORT.md`, run full TypeScript + production build + browser QA across all 15 routes, capture screenshots, commit cleanly, and push to GitHub.
