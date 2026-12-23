# VIDEYA — Stage G: Final Admin Frontend Integration Readiness Matrix (Read-Only)

**Date:** 2026-12-22
**Branch:** `feature/fe-stylish-3d-winterwear`
**Backend Reference Audited (Read-Only):** `testing worktree backend/src` (`25` module directories; zero files modified)
**Live Staging Execution Status:** **BLOCKED** — hosted Admin Preview (`VITE_API_BASE_URL` unset) awaits live staging API, CORS allowlist, Supabase staging DB/RLS, and sandbox provider keys.

---

## 1. Admin Frontend ↔ Backend Compatibility Matrix

| Admin Module | Frontend Route | Verified Backend Module | RBAC / Feature Gate | Status |
|---|---|---|---|---|
| Admin Auth & Login | `/login` (Stage D redesigned) | `admin-auth` | HttpOnly cookie, zero public reg/demo | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` |
| Executive & Role Workspaces | `/` (Stage R 5-role views) | `admin-dashboard` | `dashboard:view` (5 real roles verified) | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` |
| Orders Management | `/orders` | `admin-orders` | `orders:read/write` | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` |
| Products & Catalog | `/products` | `admin-catalog` | `products:read/write/cost_read` | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` |
| Inventory | `/inventory` | `admin-inventory` | `inventory:read/write` | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` |
| Collections & Drops | `/collections` | `admin-collections` | `collections:read/write` | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` |
| Pre-Orders | `/pre-orders` | `admin-preorders` | `preorders:read/write` | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` |
| Analytics & Selling/GST | `/analytics`, `/selling-gst` | `admin-finance`, `gst` | `analytics:read`, `finance:read/export` *(confirm `ORDER_STAFF`/`INVENTORY_STAFF` scope with Dev)* | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` |
| Shipping & Delivery OTP | `/shipping` | `shipping`, `delivery-otp` | `shipping:read/write` *(no courier GPS telemetry yet)* | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` |
| Returns & Exchanges | `/returns` | `returns` | `returns:read/write` + OWNER refund | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` |
| Product Reviews Moderation | `/reviews` | `reviews` | `reviews:read/moderate/respond` | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` |
| Staff & Roles | `/staff` | `rbac`, `admin-auth` | `staff:read/write` (OWNER invite endpoint exists. Invite acceptance, authenticated password change, session inventory and MFA remain gated.) | `PARTIALLY_IMPLEMENTED` |
| Activity Logs | `/activity-logs` | `admin-dashboard` / audit logs | `logs:read` (server-side export `ADMIN-008` pending) | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` |
| Customers / VIP / Loyalty | `/customers`, `/loyalty` | Not enabled in v1.0 | `enableCustomersCrm = false`, `enableVipLoyaltyCenter = false` | `DEFERRED_TO_APPROVED_STAGE` |
| Discounts | `/discounts` | **Absent** | `enableDiscountsCrud = false` | `BLOCKED_BACKEND` |
| Homepage Customization & Gemini AI | `/homepage-editor` | **Absent** | `enableHomepageCms = false`, `enableLookbookCms = false` | `BLOCKED_BACKEND` |
| Settings | `/settings` | **Absent** CRUD (local theme works!) | `enableBrowserSettingsCrud = false` (zero `type="submit"`) | `DEFERRED_TO_APPROVED_STAGE` |
| Customer Support Workspace | Not implemented | **Absent** (`CUSTOMER_SUPPORT` role missing) | `ROLE-006`, `SUPPORT-010..017` | `BLOCKED_BACKEND` |

## 2. Verified `ROLE_PERMISSIONS` Parity (`AdminAuthContext.tsx` === `backend/src/modules/rbac/permissions.ts`)

- `OWNER`: **`36`** perms
- `MANAGER`: **`28`** perms
- `ORDER_STAFF`: **`12`** perms
- `CONTENT_STAFF`: **`12`** perms
- `INVENTORY_STAFF`: **`7`** perms
- `CUSTOMER_SUPPORT`: **Absent** in both frontend & backend.

## 3. Hosting & Safety Notes

- The verified Preview build explicitly set demo and fixture flags to false.
- The deployment-specific Customer link was checked in Edge. It points to https://videya-customer-5mdwv61xf-videya.vercel.app/login.
- Production placeholder (`https://videya-admin.vercel.app/`) untouched.
- Merge into `testing`/`main` and Production deployment remain **NOT authorized**.

## Stage G review · 22 December 2026

These are static compatibility observations against the testing worktree at 6752ac3. They do not establish deployed provider connectivity, database permissions or end-to-end success. Signed-in writes require a separately authorized staging run. No production changes.

The testing route POST /admin/staff/invite requires OWNER and staff:write. Confirm inviteSent semantics, invitation delivery, acceptance and rotation policy with Dev. An HTTP 201 alone is insufficient proof of delivery. No invitation sent.
