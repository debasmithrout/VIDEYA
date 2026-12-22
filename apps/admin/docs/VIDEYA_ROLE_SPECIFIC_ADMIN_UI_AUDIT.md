# VIDEYA — Role-Specific Admin UI Read-Only Audit

**Date:** 2026-12-22
**Milestone:** Stage D — Read-Only Role-Specific Workspace Audit (`ROLE-001` – `ROLE-006`)
**Scope:** One shared Admin application (`apps/admin`). **Read-only audit — ZERO RBAC expansions, ZERO new apps, ZERO speculative permissions.**
**Guiding Principle:** *"Jaisa naam, waisa kaam."* (Every role sees the overview, queues, sidebar groups, and actions relevant to its job — never unapproved owner-only powers.)

---

## 1. Audited Source Files (Verified on `feature/fe-stylish-3d-winterwear`)

- `apps/admin/src/context/AdminAuthContext.tsx` (`ROLE_LABELS`, `ROLE_PERMISSIONS`)
- `apps/admin/src/components/layout/AdminLayout.tsx` (`ADMIN_NAV_ITEMS`, `V1_NAV_ENABLED_BY_PATH`, `getV1VisibleAdminNavItems`, `getGroupedVisibleAdminNavItems`)
- `apps/admin/src/config/v1Scope.ts` (`V1_ADMIN_SCOPE`)
- `apps/admin/src/App.tsx` (Route declarations — all default landing to `/`)
- `apps/admin/src/pages/*.tsx` (`PermissionRequired` guards verified on 15 modules)
- `apps/admin/src/pages/DashboardPage.tsx` (Shared `/` landing page across all 5 active roles)

> **Backend Verification Note:** Backend RBAC (`requireAdminAuth` / `permissions.ts`) was verified in prior preflight audits (`OWNER` 36, `MANAGER` 28, `INVENTORY_STAFF` 7, `ORDER_STAFF` 12, `CONTENT_STAFF` 12 perms); `backend/**` is read-only/untouched in Stage D and remains the authoritative enforcement layer. **`CUSTOMER_SUPPORT` does NOT exist in the backend or frontend role enum yet (`BLOCKED_BACKEND`).**

---

## 2. Current Role-by-Role Matrix (Frontend Reality Today)

| Role | Backend Exists? | Perms Count (`AdminAuthContext`) | Current Landing Route | Visible v1.0 Sidebar Groups & Modules | Hidden by `V1_ADMIN_SCOPE` in v1.0 | Forbidden Direct-URL Behavior | Major Gap vs "Jaisa Naam, Waisa Kaam" |
|---|---|---|---|---|---|---|---|
| **`OWNER`** | Yes | `36` | `/` (`DashboardPage`) | `OVERVIEW` (Dashboard, Analytics, Selling & GST) · `COMMERCE` (Orders, Products, Inventory, Collections & Drops, Pre-orders) · `CUSTOMERS` (Reviews, Returns & Exchanges) · `OPERATIONS` (Shipping) · `ADMINISTRATION` (Staff & Roles, Activity Logs) | `/discounts`, `/customers`, `/loyalty`, `/homepage-editor`, `/settings` | Allowed on all active routes; V1 flags gate deferred screens | Compliant for v1.0 Command Center; future **`Customization`** nav group deferred (`CUSTOM-001..003`). |
| **`MANAGER`** | Yes | `28` | `/` (`DashboardPage`) | `OVERVIEW` (Dashboard, Analytics, Selling & GST) · `COMMERCE` (Orders, Products, Inventory, Collections & Drops, Pre-orders) · `CUSTOMERS` (Reviews, Returns & Exchanges) · `OPERATIONS` (Shipping) · `ADMINISTRATION` (Activity Logs) | Same V1 flags as above | Blocked via `<PermissionRequired>` on `/staff`, `/settings`; lacks `products:cost_read`, `analytics:financial_details`, `reviews:customer_pii`, `reviews:permissions_manage`, `staff:*`, `settings:*` | Good operational separation; minor polish: consider hiding cost/margin KPI placeholders cleanly and showing operations-first SLA strip. |
| **`ORDER_STAFF`** | Yes | `12` | `/` (**shared `DashboardPage`**) | `OVERVIEW` (Dashboard, Selling & GST) · `COMMERCE` (Orders, Pre-orders) · `CUSTOMERS` (Reviews, Returns & Exchanges) · `OPERATIONS` (Shipping) | `/customers` | Blocked via `<PermissionRequired>` on `/analytics`, `/products`, `/inventory`, `/collections`, `/staff`, `/activity-logs`, `/settings` | **High UX Gap:** Lands on executive `DashboardPage` instead of an **Order Processing & Fulfillment Queue** (`/orders` or role-tailored `/` widgets for pending confirmations, packing, manifest/RTO, returns). Also has `finance:read` — verify with Dev whether `ORDER_STAFF` should see full `/selling-gst` or order-level totals only! |
| **`CONTENT_STAFF`** | Yes | `12` | `/` (**shared `DashboardPage`**) | `OVERVIEW` (Dashboard) · `COMMERCE` (Products, Collections & Drops, Pre-orders) · `CUSTOMERS` (Reviews) | `/homepage-editor` | Blocked via `<PermissionRequired>` on `/analytics`, `/selling-gst`, `/orders`, `/inventory`, `/customers`, `/discounts`, `/shipping`, `/returns`, `/staff`, `/activity-logs`, `/settings` | **High UX Gap:** Lands on shared `DashboardPage` (many executive cards hidden) instead of a **Content, Media & Merchandising Workbench** (draft products, missing images, active collections/drops, pending reviews). Future `Customization` / `Gemini AI Studio` will belong here subject to RBAC (`CMS-025`, `AI-007`). |
| **`INVENTORY_STAFF`** | Yes | `7` | `/` (**shared `DashboardPage`**) | `OVERVIEW` (Dashboard, Selling & GST) · `COMMERCE` (Products, Inventory, Pre-orders) · `ADMINISTRATION` (Activity Logs) | None extra | Blocked via `<PermissionRequired>` on `/analytics`, `/orders`, `/collections`, `/customers`, `/discounts`, `/shipping`, `/returns`, `/reviews`, `/staff`, `/settings` | **High UX Gap:** Lands on executive `DashboardPage` instead of a **Stock Control Workspace** (low/out-of-stock SKUs, variant adjustments, movement logs, reorder queue). Also carries `finance:read` — confirm with Dev whether Selling & GST visibility is intentional for `INVENTORY_STAFF`. |
| **`CUSTOMER_SUPPORT`** *(Future)* | **NO (`BLOCKED_BACKEND`)** | `0` (not in `AdminRole` union) | Not implemented | None | N/A | N/A — cannot authenticate until Dev/Sadar add role & permissions | **Future Milestone (`SUPPORT-001..018`):** Needs dedicated role in backend RBAC + Supabase schema + unified Support Queue, Conversations, Tickets, Callback Queue, Knowledge Base, AI Assist (summary only — no autonomous refunds/cancellations), authorized order context, ZERO unrestricted financials / staff management / owner settings. |

---

## 3. Direct-URL & Permission Guard Audit

Verified every route in `apps/admin/src/App.tsx`:
- Every operational page except `/` (`DashboardPage`) wraps its content in `<PermissionRequired permission="...">`.
- Unauthenticated visitors to any protected route are redirected cleanly via `<Navigate to="/login" replace />`.
- Unknown routes redirect safely to `/` (which itself sits inside `<AdminProtectedShell>`).
- **Finding (`ROLE-GAP-01`):** `DashboardPage.tsx` checks individual card permissions (`canReadAnalytics`, `canReadFinance`, `canReadOrders`, `canReadInventory`, etc.) rather than rendering a dedicated task-oriented workspace per role. That prevents data leakage, **but** leaves `ORDER_STAFF`, `CONTENT_STAFF`, and `INVENTORY_STAFF` staring at a partially stripped executive dashboard instead of a focused daily queue.
- **Finding (`ROLE-GAP-02`):** Both `ORDER_STAFF` and `INVENTORY_STAFF` currently hold `finance:read` in `ROLE_PERMISSIONS`, exposing `/selling-gst` in their sidebar. **Do NOT remove unilaterally** — confirm with Dev in shared project chat whether backend `permissions.ts` intends `finance:read` for those two roles!
- **Finding (`ROLE-GAP-03`):** `V1_ADMIN_SCOPE` gates `/homepage-editor`, `/customers`, `/loyalty`, `/discounts`, and `/settings` across ALL roles in v1.0. Even when a user clicks `/settings` directly, `SettingsReadOnlyPolicyView` enforces zero `type="submit"` elements. (Stage D's new **Appearance** control inside `GeneralSettingsSection` is a pure local device preference — NOT a store configuration mutation.)

---

## 4. Recommended Follow-Up Milestone Plan (Do NOT Execute in Stage D)

1. **Wait for Dev & Sadar Replies** on:
   - Whether each role gets a role-specific `/` view or role-based post-login redirect (preserving one shared Admin app).
   - Whether `ORDER_STAFF` and `INVENTORY_STAFF` should retain `finance:read` on `/selling-gst`.
   - Exact `CUSTOMER_SUPPORT` permission names (`support:read`, `support:respond`, `support:callbacks`, `support:tickets_assign`, etc.) and API contracts.
2. **Track Individually in Master Backlog:** Added `ROLE-001` through `ROLE-006` and `SUPPORT-001` through `SUPPORT-018` inside `apps/admin/docs/VIDEYA_FRONTEND_MASTER_BACKLOG.md`.
3. **Never:**
   - Do NOT split Admin into 6 separate applications.
   - Do NOT hide unauthorized backend actions with CSS alone (backend RBAC stays authoritative).
   - Do NOT enable `CUSTOMER_SUPPORT` as a selectable role in UI until Dev & Sadar deliver the verified contract.
