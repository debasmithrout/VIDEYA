# VIDEYA — Project Context, Decisions, Known Bugs & Roadmap (Sanitized)

**Date:** 18 December 2026 | **Active Integration Branch:** `testing` | **Scope:** V1.0 (Phases 1–6 frozen + Phase 7 Customer Motion/Cart Sync)

---

## 1. Project Context & Team Ownership

| Owner | Scope | Ownership Boundary |
|---|---|---|
| **Vishal** | `apps/customer/**`, `apps/admin/**`, Frontend QA | Storefront UI/UX, Admin UI, accessibility/responsive QA, Vercel preview hosting. |
| **Dev** | `backend/**`, `services/python/**` | Fastify/Zod REST API (`/api/v1`), Better Auth / Supabase JWT verification, RBAC (`OWNER`, `MANAGER`, `INVENTORY_STAFF`, `ORDER_STAFF`, `CONTENT_STAFF`), GST tax & order transitions, Resend/PDF invoice workers, backend Vitest suites. |
| **Sadar** | `supabase/**`, `integrations/**` | PostgreSQL schema, ordered migrations (`202612110001..202612110010`), RLS policies (`52/52` public tables), `SECURITY DEFINER` RPCs + ACL hardening, provider adapters (`cloudinary`, `shiprocket`, `notifications`). |

---

## 2. Current Development & Verification Baseline

- **Backend (`testing` @ `b7239d1`+):** Phases 1–6 complete + V1.0 Resend transactional email workflows & zero-dependency PDF 1.4 GST invoice generator integrated (`0021fce`). `vitest run`: **`32/32` files, `141/141` tests PASS**; `tsc --noEmit` & build PASS.
- **Customer (`apps/customer`):** V1.0 Phases 1–6 + Phase 7 motion/Lookbook runway gestures + Phase 9C cart-sync fix integrated. **Zero direct `@supabase/supabase-js` runtime client usage** (cookie-authenticated API calls only). `tsc --noEmit` PASS; **`66/66` tests PASS** (via offline loader).
- **Admin (`apps/admin`):** V1.0 Phases 1–6 (Orders, Products, Inventory, Pre-Orders, Collections/Drops, Shipping, Returns 13-state lifecycle, Reviews moderation, Selling & GST Count, Analytics, Staff, Activity Logs) with `VITE_ADMIN_USE_FIXTURES=false`. `tsc --noEmit` PASS; **`15/15` tests PASS**.
- **Phase 10 Live Master E2E Checkpoint (`17 Dec 2026`, `b7239d1`):** **`11 / 11 [ACTUAL_PASS]`** across hardened local stack (`5173`, `5174`, `5000`, `127.0.0.1:54321`): Catalog/CORS/401 security gates, preserved homepage order (`Hero -> Lookbook -> Winterwear/Drops -> Release`), Guest-to-Auth single cart merge & F5 stability, Profile/Address/PIN/Stock caps, Checkout Step 1 -> Step 2 Delhi Address & GST quote/UI, Cross-user IDOR (`404`), Customer Logout cleanup, `17 / 17` Admin OWNER SPA routes (`0` errors), Cross-portal RBAC (`401`), Admin finance (`200`) & logout revocation (`401`), and `5`-viewport (`360px`–`1440px`) responsive checks (`0` overflows).

---

## 3. Approved Architectural & Security Decisions

1. **V1.0 Frozen Scope:** Strictly Indian fashion (`XXS`–`XXXL`), Storefront + Checkout GST + Cashfree (`ON HOLD`) / COD + Reviews + Returns + Delivery OTP + Admin Operations/Selling & GST. Numeric sizes, standalone CRM CRM CRUD, discount CRUD, homepage CMS, wishlist persistence, and helpful votes are deferred to V1.1+.
2. **Cookie-Only Frontend Transport:** Customer and Admin never embed Supabase `service_role` keys or call Supabase REST directly in V1.0; all browser mutations require `credentials: 'include'` + allowlisted `Origin`/`Referer` CSRF validation.
3. **Cart Sync Ownership Tracking:** `StorefrontContext` stores `videya_cart_sync_owner_v1` in `localStorage` so page refreshes pull `GET /api/v1/cart` cleanly without re-POSTing guest cart lines (`POST /api/v1/cart/items` runs once per guest-to-authenticated login).
4. **Loopback-Only Local Supabase Hardening:** Use `scripts/supabase/start-local-hardened.ps1` + `rebind-loopback.mjs` whenever starting `videya-local` so Docker does not bind `54321`, `54322`, or `54324` on `0.0.0.0` / `[::]`.
5. **Mandatory Companion `SECURITY DEFINER` ACL Restore:** Any `pg_restore` MUST execute the exported `REVOKE ALL ... FROM PUBLIC, anon, authenticated, service_role` + selective `GRANT EXECUTE` manifest immediately afterward to prevent Supabase `pg_default_acl` privilege regression (`secdef_exposed=0`).
6. **Transactional Email Architecture:** Extend existing Resend HTTPS REST client (`integrations/notifications/client.ts`) rather than SMTP/nodemailer; keep email dispatch disabled in dev until verified sending domain + SPF/DKIM/DMARC are configured.

---

## 4. Known Issues & Defects Requiring Coordination

1. **Cloudinary Live Media E2E Blocked (`503 MEDIA_STORAGE_UNCONFIGURED`):** Server-side `CLOUDINARY_*` credentials have not yet been configured in any shared local environment. Application fail-closed gates (`401` unauth, `400` bad folder, `404` review ownership, `503` unconfigured) pass cleanly.
2. **`cartSyncService.ts` Tight Request Timeouts Under Latency Spikes:** `apps/customer/src/services/cartSyncService.ts` sets `timeoutMs: 4000` (`fetchServerCart`) and `5000` (`addServerCartItem` / mutations). Under burst/slow upstream latency (>5s), the frontend can abort after DB commit, leaving `videya_cart_sync_owner_v1` unset and duplicating cart quantity on reload. Recommended fix (Vishal coordination): raise timeouts to `12000–15000ms` and reconcile server cart before retrying.
3. **Admin Rapid Hard-Reload Burst vs `RATE_LIMIT_MAX=100 / 60s`:** `AdminStoreProvider` fires ~10–11 parallel calls per full page reload; ~10 rapid hard reloads within 60s hit `429 RATE_LIMITED`, causing `AdminAuthContext` to redirect `/admin/auth/session` `429` responses to `/login`. Normal SPA navigation avoids this cleanly (`17/17` routes PASS). Recommended fix: distinguish transient `429`/`5xx` from `401` in `AdminAuthContext`.
4. **Notification Outbox Migration Pending After `0010`:** `supabase/migrations` currently ends at `202612110010_stage6_integrations.sql`. Backend `0021fce` includes clean graceful fallback `{ enqueued: false }` when the V1.0 outbox RPC/table extensions are absent; coordinate migration with Sadar before live email outbox testing.
5. **Bundle Size / Phase 7 Warning (Non-Blocker):** Vite entry & lazy Three.js chunks exceed the 500 kB warning threshold.

---

## 5. Provider Integration Status & Deployment Roadmap

| Stage | Provider / Workstream | Status | Owner & Gate to Unblock |
|---|---|---|---|
| **1–4** | Core API, Auth, DB Migrations `0001–0010`, Hardening, Localhost E2E | **COMPLETE** | Verified on `testing` (`222/222` offline, `11/11` Master E2E). |
| **5** | **Cloudinary** (Product & Review Media) | **BLOCKED (Next Up)** | Needs test `CLOUDINARY_*` env vars configured locally + live signed upload/retrieval/cleanup E2E. |
| **6** | **Shiprocket** (Rates, AWB, Reverse Pickup) | **BLOCKED** | Needs approved API user (`Lite` plan lacks full developer APIs; no isolated carrier sandbox — use local mock/stub first). |
| **7** | **MSG91 + TRAI DLT** (SMS / Delivery OTP) | **BLOCKED** | Commercial SMS requires TRAI DLT onboarding (`₹5,900` fee) + approved sender/template IDs. |
| **8** | **Resend + Custom Domain DNS** (Transactional Emails + PDF Invoices) | **BLOCKED** | Needs custom domain purchase, DNS (SPF/DKIM/DMARC), restricted API key, and Sadar outbox migration after `0010`. |
| **Hold** | **Cashfree Payments** | **ON HOLD** | Explicit owner hold — keep disabled; never simulate fake payment success. |
| **Hold** | **Phase 8 Cinematic Customer UI** | **ON HOLD** | Preserved on `feature/fe-phase-8-creative-experience` (`9171ae5`) + private recovery archive (`after-dark`); never merge into `testing`. |
| **Staging / Prod** | Shared Staging & Production (`main`) | **HOLD / DO NOT DEPLOY** | Requires Stage 5–8 sign-off, Cashfree/payment unhold, fresh isolated restore drill, and explicit owner release approval. |
