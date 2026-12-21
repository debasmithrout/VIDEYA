# VIDEYA — MASTER FRONTEND & INTEGRATION BACKLOG

**Maintained by:** Vishal (Frontend UI/UX & Integration)
**Repository:** `https://github.com/debasmithrout/VIDEYA.git`
**Branch:** `feature/fe-stylish-3d-winterwear`
**Corrected in:** **Phase 9.6.1 — Merchandising & Campaign Control Center**

> **Roadmap Correction Notice:** A prior draft of this backlog inaccurately listed Phase 9.6.1 as integration hardening and a combined `testing` branch merge. **Corrected:** The authorized **Phase 9.6.1** is **Merchandising & Campaign Control Center** (`apps/admin/**`). **No `testing` branch merge, `main` merge, or production deployment is authorized by this backlog.** Future branch merges require explicit separate authorization from Vishal.

---

## 1. Complete Approved Execution Roadmap (Section 57 A–G)

| Stage | Milestone | Scope & Primary Focus | Integration / Merge Authorization |
|---|---|---|---|
| **A** | **Phase 9.6.1** *(Completed UI/UX)* | Admin Merchandising & Campaign Control Center (`Collections & Drops`, `Pre-Orders`, `Discounts`, `Homepage Editor`, & Master Backlog Correction) | Frontend-only (`apps/admin/**`) |
| **B** | **Customer Experience Refinement** | Customer & Admin demo cleanup, existing right Member Access drawer, Customer login/signup/forgot-password cleanup, permanent real Customer Dashboard, collapsible left account rail, red Logout | Pending dedicated Customer phase + Dev/Vishal alignment |
| **C** | **Connected Features** | Google Maps address picker (Customer Saved Addresses), Customer/Admin Review Sync verification, full Returns & Refunds lifecycle timeline, backend-verified VIP Pass membership badges | Depends on Dev BE parity & Sadar provider verification |
| **D** | **Appearance & Customization** | Customer & Admin `Light` / `Dark` / `System` Theme (default `Light`), plus independent optional **Liquid Glass** experience (`Light/Dark/System × Standard/Liquid Glass`, default `OFF`) with isolated React/Tailwind/WebGL2 compatibility prototype | Customer Liquid Glass approved; Admin Liquid Glass awaits Vishal scope decision |
| **E** | **Payment & Invoice Motion** | Authentic post-confirmation payment success animation & live invoice-generation motion sequence | Awaits Dev chat animation reference & Cashfree/invoice backend confirmation |
| **F** | **Phase 9.7** | Complete 12-viewport & physical-device optimization (`320px`–`3840px`, portrait/landscape, touch/pointer/keyboard, performance, accessibility, regression readiness) | Frontend readiness assessment |
| **G** | **Live Integration Readiness** | Controlled live end-to-end backend, Supabase RLS/migrations, & external provider connectivity verification | **Requires explicit separate approval (NOT authorized yet)** |

---

## 2. Individually Tracked Master Requirements Registry

### 2A. Demo Cleanup & Fixture Isolation (`DEMO-001` – `DEMO-005`)

| ID | Requirement | Scope | Status | Owner | Backend Dependency | Approval Requirement | Target Phase | Acceptance Criteria | Evidence | Verification Status |
|---|---|---|---|---|---|---|---|---|---|---|
| `DEMO-001` | Remove demo profile photos, fictional identities, fake orders/history/reviews/metrics/notifications/tracking, and placeholder unverified media from Customer & Admin live UIs | Both | Planned | Vishal | All customer/admin endpoints read live DB (`/api/v1/*`) | Vishal UX review | B — Customer Refinement + Admin cleanup | Zero hardcoded personas/fake metrics in non-QA builds | Audit of `adminFixtures.ts` & Customer stores | Pending Execution |
| `DEMO-002` | Remove ALL public demo-entry controls and public demo account preview buttons from Customer & Admin UIs | Both | Planned | Vishal | Cookie auth endpoints active | Vishal UX review | B — Customer Refinement | Zero "PREVIEW ACCOUNT (DEMO)" buttons reachable in production | Login & Drawer audit | Pending Execution |
| `DEMO-003` | Replace removed demo blocks with real backend data or honest loading / empty / error / unavailable states | Both | In Progress (Admin 9.1–9.6.1 done) | Vishal | Validated backend error envelopes (`401`/`403`/`503`) | Dev contract parity | A (Admin) & B (Customer) | No silent fallback from failed live API to fixtures | `AdminStoreContext`, `tests/` | Admin Verified (`42/42`) |
| `DEMO-004` | Preserve isolated automated-test and `?preview=qa` fixtures while ensuring `?preview=qa` NEVER activates in production bundles | Both | Implemented (Admin) / Planned (Customer) | Vishal | Vite `import.meta.env.DEV \|\| __VIDEYA_PREVIEW_DEMO__` guard | Security gate | A & F | Production `isDevFixtureModeEnabled()` returns `false`; CRM/Discounts/Homepage stay locked | `CustomersPage.tsx`, `DiscountsPage.tsx`, `HomepageEditorPage.tsx`, `tests/phase96AdminControlSecurity.test.tsx` | Verified in Admin SSR & build |
| `DEMO-005` | Maintain Demo Removal and Real Implementation Tracker alongside permanent account dashboard layout | Customer | Planned | Vishal | Live profile/order/wishlist/address APIs | Vishal | B — Customer Refinement | All demo removals mapped to real API sources in tracker table (§3 below) | Tracker initialized below | Pending Execution |

---

### 2B. Member Access Drawer & Customer Auth (`AUTH-001` – `AUTH-005`)

| ID | Requirement | Scope | Status | Owner | Backend Dependency | Approval Requirement | Target Phase | Acceptance Criteria | Evidence | Verification Status |
|---|---|---|---|---|---|---|---|---|---|---|
| `AUTH-001` | Upgrade existing right-side **Member Access** slide-in drawer (navbar profile trigger): Guest Sign In primary + Create Account accessible | Customer | Planned | Vishal | `POST /api/v1/auth/login`, `/register` | Vishal visual approval + Dev chat compatibility reply | B — Customer Refinement | Existing right drawer preserves slide-in UX with clean Sign In / Create Account entry | Prompt §45 | Pending Dev & Vishal |
| `AUTH-002` | Remove Admin Access tab, "Switch to Admin Access", Admin Access Gateway, combined Customer+Admin headlines, and DEV PREVIEW mock blocks from Customer login/drawer | Customer | Planned | Vishal | Dedicated Admin login `/login` on `:5174` isolated from `:5173` | Vishal visual approval + Dev confirmation | B — Customer Refinement | Zero Customer-to-Admin links or public Admin registration paths on Customer storefront | Prompt §45–46 | Pending Execution |
| `AUTH-003` | Place Forgot Password cleanly inside login form (near/below password field) while preserving Email/Password, Google Sign-In, & verification flows | Customer | Planned | Vishal | `POST /api/v1/auth/recover`, `/reset-password` | Vishal layout approval | B — Customer Refinement | Accessible form validation, zero navbar overlap/clipping, responsive on `320px+` | Prompt §46 | Pending Execution |
| `AUTH-004` | Authenticated right-side Member Access drawer: real avatar or initials, customer name, normal non-member welcome vs VIP badge, account route links, & red Logout | Customer | Planned | Vishal | `/api/v1/customer/profile`, `/auth/logout`, `/vip` status | Dev API contract check | B & C | Only supported account routes exposed; red Logout calls real `/auth/logout` | Prompt §45 | Pending Execution |
| `AUTH-005` | Enforced separation of Customer & Admin authentication tokens/cookies and zero assumption that hiding links replaces RBAC | Both | Verified (Admin) / Pending (Customer cleanup) | Dev & Vishal | HttpOnly cookie isolation + `requireAdminAuth` | Security review | Ongoing | `401`/`403` enforced server-side regardless of client URL navigation | Admin backend + Edge CDP tests | Verified for Admin |

---

### 2C. Real Customer Account Dashboard & Connected Features (`ACCOUNT-001`–`ACCOUNT-004`, `MAPS-001`–`003`, `REVIEWS-001`–`003`, `RETURNS-001`–`004`, `VIP-001`–`004`)

| ID | Requirement | Scope | Status | Owner | Backend Dependency | Approval Requirement | Target Phase | Acceptance Criteria | Evidence | Verification Status |
|---|---|---|---|---|---|---|---|---|---|---|
| `ACCOUNT-001` | Convert preview account dashboard design permanently into the real authenticated Customer Dashboard (Overview, Profile, Orders, Wishlist, Saved Addresses, Reviews, Returns, VIP Pass, Settings) | Customer | Planned | Vishal | `/api/v1/customer/*`, `/orders`, `/returns`, `/reviews` | Vishal visual check | B — Customer Refinement | Real customer identity, counts, and verification badges rendered (never demo data) | Prompt §47 | Pending Execution |
| `ACCOUNT-002` | Left-side collapsible account navigation sidebar (expanded icons+labels, collapsed icon rail, mobile drawer, tooltips, keyboard/touch, active state, red Logout) separate from right Member Access drawer | Customer | Planned | Vishal | None | Vishal UI approval | B — Customer Refinement | Responsive collapse/drawer transitions, keyboard focus management | Prompt §47 | Pending Execution |
| `ACCOUNT-003` | Surface real contact verification status (email/mobile) without unverified fake green badges | Customer | Planned | Vishal & Dev | `public.customers.email_verified`, `mobile_verified` | Backend parity | B — Customer Refinement | Shows accurate Verified vs Unverified badge from backend session/profile | Prompt §47 | Pending Execution |
| `ACCOUNT-004` | Support Wishlist & Customer Settings persistence cleanly where DB schema supports (`REQUIRES_SADAR_SCHEMA_CHANGE` for `public.wishlists`) | Both | Blocked (Schema) | Sadar & Dev | Missing `public.wishlists` / preferences table in V1.0 10-migration DB | Sadar schema migration | C / v1.1 | Explicit disclosure until Wishlist DB persistence lands | Live DB coverage matrix | Schema Gap Documented |
| `MAPS-001` | Customer Saved Addresses: "Select from Google Maps" + location pin / reverse geocode + editable auto-fill + manual entry fallback | Customer | Blocked (Audit Pending) | Vishal & Sadar & Dev | Google Maps API key policy + `/customer/addresses` geocode/save check | Dev & Sadar chat reply | C — Connected Features | Manual address entry always works; Google Maps never faked if key absent | Prompt §48 | Pending Dev & Sadar |
| `MAPS-002` | Separate audit of Customer Saved Address map picker vs Admin Shipment route GPS telemetry (previously reported unavailable in Phase 9.5) | Both | Documented | Vishal & Dev & Sadar | Distinct Google Maps JS vs Shiprocket tracking webhook contracts | Dev & Sadar reply | C — Connected Features | No conflated address vs live courier telemetry assumptions | `PHASE_9_5_COMMERCE_OPERATIONS_REPORT.md` | Audited in 9.5 |
| `MAPS-003` | Address creation/editing persistence flows directly into Checkout address selection | Customer | Planned | Vishal & Dev | `/api/v1/customer/addresses`, `/checkout/quote` | Backend integration | C — Connected Features | Saved coordinates/PIN match backend checkout availability | Prompt §48 | Pending Live E2E |
| `REVIEWS-001` | Full Customer ↔ Backend ↔ Admin Review Moderation synchronization (submit -> persist -> moderate -> update -> publish) | Both | Admin Implemented / E2E Pending | Dev & Vishal | `/api/v1/reviews/*`, `/api/v1/admin/reviews/*` | None | C — Connected Features | Matching record IDs, verified-purchase status, moderation history, no fabricated reviews | Phase 5/6/9.5 Admin + `phase6Reviews.test.ts` | Pending Combined E2E |
| `REVIEWS-002` | Signed Cloudinary media upload for customer review photos & admin moderation visibility | Both | Partially Verified / Env Pending | Sadar & Dev | Cloudinary cloud/key/secret in backend `.env` | Sadar Cloudinary parity | C — Connected Features | Real signed upload URL; graceful error when unconfigured | `uploadAdminSignedMedia` | Pending Provider Env |
| `REVIEWS-003` | Display real Customer `My Reviews` moderation status cleanly (`Pending`, `Approved`, `Rejected`, `Hidden`, official response) | Customer | Planned | Vishal | `/api/v1/customer/reviews` or order review linkage | Dev route confirmation | C — Connected Features | Matches Admin `product_reviews` status without mock pills | Prompt §49 | Pending Execution |
| `RETURNS-001` | Display full 13-state authoritative return & refund timeline on Customer side (`Requested` -> evidence -> verification -> pickup -> received -> QC -> refund/replacement completion) | Customer | Admin Implemented / Customer Sync Pending | Vishal & Dev | `/api/v1/returns/*`, `return_timeline_events` | Backend sync | C — Connected Features | Zero fabricated timeline steps; distinguishes Approved vs Refund Completed | Phase 9.5 Admin Returns + Prompt §50 | Pending Sync |
| `RETURNS-002` | Honest Failed / Rejected / Pending / Unavailable courier/refund states with zero fake success badges | Both | Admin Implemented / Customer Audit Needed | Vishal | Cashfree refund & Shiprocket reverse pickup routes | None | C — Connected Features | 503/409/422 errors surfaced honestly | Phase 9.5 Admin verified | Admin Verified |
| `VIP-001` | Surface backend-authoritative VIP membership badge at top of Customer Account & Member Access Drawer (ordinary welcome for 0-order/non-members) | Customer | Blocked (Backend VIP) | Dev & Vishal | Authoritative VIP calculation endpoint/claim + Sadar schema (if `loyalty_accounts` needed) | Dev confirmation | C — Connected Features | Frontend NEVER computes or auto-upgrades VIP tier from 0 orders | Prompt §51 | Pending Dev |
| `VIP-002` | Preserve planned tier thresholds strictly as backend spec (Regular 1–4, Loyal 5–9, Elite 10–19, VIP 20+ delivered non-refunded orders; cancelled excluded) | Backend Spec | Awaiting Dev | Dev | Order aggregation SQL / backend service | Dev & Business approval | C — Connected Features | No client-computed tier overrides, no fake subscriptions/fees | Prompt §51 | Pending Dev |
| `VIP-003` | Keep unapproved 60-day inactivity expiration rule disabled unless explicitly approved by product/business policy | Both | On Hold | Dev & Owner | Policy confirmation | Owner + Dev approval | C — Connected Features | Not implemented unapproved | Prompt §51 | On Hold |
| `VIP-004` | Preserve `V1_ADMIN_SCOPE.enableVipLoyaltyCenter = false` until Admin CRM & Loyalty backend contracts launch | Admin | Verified Gated | Vishal | `/api/v1/admin/customers` & VIP APIs | V1.1 gate | Ongoing | Production hides `/customers` & `/loyalty` cleanly | `v1Scope.ts`, `v1ScopeAlignment.test.tsx` | Verified |

---

### 2D. Payment & Invoice Motion + Appearance (`PAYMENT-001`–`004`, `THEME-001`–`006`, `GLASS-001`–`008`)

| ID | Requirement | Scope | Status | Owner | Backend Dependency | Approval Requirement | Target Phase | Acceptance Criteria | Evidence | Verification Status |
|---|---|---|---|---|---|---|---|---|---|---|
| `PAYMENT-001` | Premium Payment Processing & Backend-Confirmed Payment Success Animation (never triggered by SDK callback alone without backend verify) | Customer | Planned / Blocked on Dev Ref | Vishal & Dev | `POST /api/v1/payments/cashfree/verify` + Dev motion reference | Dev chat reply + Vishal visual approval | E — Payment & Invoice Motion | Reduced-motion & payment failure states handled cleanly | Prompt §52 | Awaiting Dev Chat Reply |
| `PAYMENT-002` | Invoice / Bill Generation Animation -> Invoice-Ready state -> real Invoice Download & Order Tracking CTA | Customer | Planned | Vishal & Dev | `/api/v1/orders/:id/invoice` status & PDF/GST data | Dev chat reply | E — Payment & Invoice Motion | Never fabricates ready invoice while generation is pending | Prompt §52 | Awaiting Dev Chat Reply |
| `PAYMENT-003` | Formal Chat Request to Dev for agreed payment/invoice reel/animation reference & webhook/polling endpoints | Both | Action Required | Dev | Written response in project chat | Dev reply | Immediate (Before Phase E) | Explicit citation in chat & report | Prompt §52 / §59 | Pending Dev Reply |
| `PAYMENT-004` | Preserve Cashfree server-side pricing, GST calculation, & webhook authorization cleanly | Both | Verified in V1.0 | Dev | Existing `payments` & `checkout` routes | Cashfree activation | Ongoing | Zero client tax/total authority | Backend audit | Preserved |
| `THEME-001` | Light / Dark / System Theme support across BOTH Customer & Admin, defaulting to **LIGHT / WHITE** for new users | Both | Planned (Deferred in 9.6 / 9.6.1) | Vishal | Optional cross-device settings API later; safe non-sensitive `localStorage` fallback | Customer & Admin Dark Mode Approved | D — Appearance | `Light (Default)` active on fresh visit; no startup FOUC flash | Prompt §53 | Not Yet Started |
| `THEME-002` | Customer Theme selector strictly inside `Account Settings -> General -> Appearance / Theme` (NO public navbar toggle) | Customer | Planned | Vishal | Safe client preference storage | Approved by User | D — Appearance | Controls strictly inside Account Settings; intentional dark AFTER DARK sections preserved cleanly | Prompt §53 | Not Yet Started |
| `THEME-003` | Admin compact Sun/Moon quick toggle in top Header PLUS `Light / Dark / System` selector inside Settings | Admin | Planned | Vishal | Safe independent Admin preference storage (`videya_admin_theme`) | Approved by User | D — Appearance | Independent from Customer storage key; no dark flash | Prompt §53 | Not Yet Started |
| `THEME-004` | System option dynamically tracks OS `prefers-color-scheme` and persists user overrides across reloads | Both | Planned | Vishal | MatchMedia listener + safe inline pre-hydration boot check | Approved by User | D — Appearance | Works seamlessly in SSR/browser reload without white/black flicker | Prompt §53 | Not Yet Started |
| `THEME-005` | Adapt all Charts, Tables, Forms, Dialogs, Icons, Navigation, & Media Overlays cleanly under Dark Mode | Both | Planned | Vishal | Design tokens CSS audit | Vishal visual QA | D — Appearance | WCAG AA contrast met in both Light and Dark | Prompt §53 | Not Yet Started |
| `THEME-006` | Preserve intentional Customer AFTER DARK hero & White 3D Runway canvas regardless of theme setting | Customer | Planned | Vishal | Lookbook & Hero CSS isolation | Brand rule | D — Appearance | 3D Runway remains crisp white even in Dark mode | Prompt §53 | Not Yet Started |
| `GLASS-001` | Optional **Liquid Glass Experience** toggle independent of Light/Dark/System (`6` matrix modes, default **Light + Liquid Glass OFF**) | Customer (Approved) / Admin (Needs Vishal Decision) | Planned | Vishal | Reference `bilalgursen/liquid-glass` / `liquidglass.onemorethink.dev` | Customer approved; Admin needs Vishal confirmation | D — Appearance | Turning Liquid Glass OFF preserves baseline UI untouched | Prompt §54 | Not Yet Started |
| `GLASS-002` | Customer control location: `Account Settings -> General -> Appearance -> Liquid Glass Experience` | Customer | Planned | Vishal | Local preference storage | Approved by User | D — Appearance | Immediate smooth opt-in with graceful reduced-motion fallback | Prompt §54 | Not Yet Started |
| `GLASS-003` | Pre-implementation compatibility prototype: React `18.3` + Tailwind `3.4` + Vite `6` vs reference repo React `19` + Tailwind `4` + WebGL2 (license & dependency audit) | Both | Investigation Pending | Vishal | Clean isolated branch/prototype BEFORE touching Customer app | Technical prototype pass | D — Appearance | Zero unreviewed React 19 / Tailwind 4 blind upgrades; license check documented | Prompt §54 | Pending Prototype |
| `GLASS-004` | Selective use of Liquid Glass surfaces (`Navbar`, `Search`, `Primary Buttons`, `Tabs`, `Switches`, `Member Access Drawer`, `Bag Drawer`, `Quick View`, `Confirmation Dialogs`, `Toasts`, supported transitions) — NEVER on product photos/descriptions, dense financial tables, invoices, checkout fields, or white 3D runway | Customer | Planned | Vishal | Hardware WebGL2/perf benchmark | Vishal visual approval | D — Appearance | Zero readability degradation; Electric Blue brand preserved | Prompt §54 | Not Yet Started |
| `GLASS-005` | Audit all candidate components from `bilalgursen/liquid-glass` (`GlassButton`, `GlassActionButton`, `GlassTabs`, `GlassBadge`, `GlassSlideToConfirm`, `GlassCard`, `GlassButtonGroup`, `GlassDropdownMenu`, `GlassPopover`, `GlassMenu`, `GlassDialog`, `GlassAccordion`, `GlassToaster`, `GlassDateReel`, `GlassSearch`, `GlassInput`, `GlassSelect`, `GlassLens`, `RangeSlider`, `Switch`, `Checkbox`, `sweepPage`) mapping ONLY to real interactions | Customer | Planned | Vishal | UI component mapping audit | Vishal review | D — Appearance | No forced widget bloat | Prompt §54 | Not Yet Started |
| `GLASS-006` | Performance & Capability Graceful Fallbacks: unsupported WebGL2, low frame timing, `prefers-reduced-motion: reduce`, & graphics context loss (never classify by device brand/price alone) | Both | Planned | Vishal | Runtime WebGL2 / FPS frame probe | Engineering invariant | D — Appearance | Clean CSS backdrop or solid-surface fallback when WebGL disabled | Prompt §54 | Not Yet Started |

---

### 2E. Phase 9.6.1 Merchandising Control Center (`MERCH-001`–`MERCH-006`) & Multi-Device Optimization (`RESP-001`–`004`, `QA-001`–`004`)

| ID | Requirement | Scope | Status | Owner | Backend Dependency | Approval Requirement | Target Phase | Acceptance Criteria | Evidence | Verification Status |
|---|---|---|---|---|---|---|---|---|---|---|
| `MERCH-001` | Collections Management Light Command Center redesign: KPIs, Table/Grid toggle, search/filters/sort/pagination, Detail drawer, Create/Edit form, neutral missing-media fallbacks | Admin | Implemented | Vishal | `/admin/collections`, `/activate`, `/archive` | Complete | **A — Phase 9.6.1** | Non-optimistic confirmation flow, locked slug on edit, zero fake photos | `CollectionsDropsPage.tsx`, `src/components/collections/*` | Verified in 9.6.1 |
| `MERCH-002` | Collection Product Association UX: Searchable catalog pool, duplicate prevention, keyboard/touch Move Up/Down ordering mapped to `PUT /admin/collections/:id/products` | Admin | Implemented | Vishal | `PUT /admin/collections/:id/products` | Complete | **A — Phase 9.6.1** | Ordered array preserved; zero optimistic illusion | `CollectionProductSelector.tsx` | Verified in 9.6.1 |
| `MERCH-003` | Drops & Sequential Release Windows IST: Upcoming/Live/Past overview KPIs, chronological Release Timeline, validated Drop Editor, `POST /admin/drops/:id/evaluate-schedule` action (zero local-clock auto-publish) | Admin | Implemented | Vishal | `/admin/drops`, `/evaluate-schedule` | Complete | **A — Phase 9.6.1** | Explicit IST validation (`endDateIst > launchDateIst`), non-optimistic save | `src/components/drops/*` | Verified in 9.6.1 |
| `MERCH-004` | Pre-Orders Workspace: Isolated KPI metrics (distinguishing allocation book value from cash collected), all 8 backend states, search/filters, Reservations Detail Drawer (`GET /admin/pre-orders/:id/customers`) with masked emails, validated Editor | Admin | Implemented | Vishal | `/admin/pre-orders/*`, `/activate`, `/deactivate`, `/customers` | Complete | **A — Phase 9.6.1** | Confirmation dialogs on status/toggle changes; non-optimistic updates | `PreOrdersPage.tsx`, `src/components/preorders/*` | Verified in 9.6.1 |
| `MERCH-005` | Discounts & Promotions redesign preserving `V1_ADMIN_SCOPE.enableDiscountsCrud = false` gate in v1.0 while offering DEV/Preview-only `?preview=qa` workspace (`DiscountOverview`, `PromotionDirectory`, `DiscountEditorDrawer`) | Admin | Implemented (v1.0 Gated) | Vishal | Pending `/api/v1/admin/discounts` in v1.1 | Production gate locked | **A — Phase 9.6.1** | `?preview=qa` disabled in production; zero fake pricing overrides | `DiscountsPage.tsx`, `src/components/discounts/*` | Verified in 9.6.1 |
| `MERCH-006` | Homepage & Campaign Studio preserving `V1_ADMIN_SCOPE.enableHomepageCms = false` + `enableLookbookCms = false` in v1.0 while upgrading 3-column QA workspace (Mandatory sections 1–4 locked: `HeroBannerBand`, `LookbookStudio`, `DealsPedestalStrip`, `FlipWindowDeck`; Phone/Tablet/Desktop/Large simplified preview; slide & media validation) | Admin | Implemented (v1.0 Gated) | Vishal | Pending `/api/v1/admin/homepage` in v1.1 | Production gate locked | **A — Phase 9.6.1** | Customer storefront files untouched; `?preview=qa` blocked in prod | `HomepageEditorPage.tsx`, `src/components/homepage/*` | Verified in 9.6.1 |
| `RESP-001` | Customer full multi-device optimization across phones (small/large Android, iPhone safe areas/Safari viewport), tablets/iPads, laptops, desktops, ultrawide, FHD, TVs, & 4K displays (`320px`–`3840px` + portrait/landscape) | Customer | Planned | Vishal | None | Vishal visual QA | F — Phase 9.7 | Fluid typography/cards, touch without hover traps, max-width containment, 0 whole-page horizontal overflow | Prompt §55 | Pending Phase 9.7 |
| `RESP-002` | Admin 12-viewport desktop-first responsive verification (`320x568` through `3840x2160`) across merchandising & control modules | Admin | Verified (Merchandising + Security) | Vishal | None | Complete for Admin 9.1–9.6.1 | **A — Phase 9.6.1** | Dedicated mobile Admin polish beyond baseline usability remains subject to Vishal approval | Edge CDP sweep | Verified in 9.6.1 |
| `RESP-003` | Clear distinction between headless Chromium/Edge emulated viewport QA vs real physical-device QA in all reports | Both | Enforced | Vishal | None | Documentation invariant | Ongoing | Reports never claim physical-device coverage from CDP emulation alone | Reports 9.1–9.6.1 | Enforced |
| `QA-001` | Remaining Module Inventory (Customer Support, Email/Invoice, Lookbook CMS, Style Gallery, Restock Demand) cleanly classified without unapproved expansion | Admin | Audited | Vishal | Separate backend/Sadar schemas needed for Support & Email CMS | Out of V1 scope unless approved | **A — Phase 9.6.1** | Exact scope table in `PHASE_9_6_1_MERCHANDISING_CONTROL_REPORT.md` | §11 of Report | Verified in 9.6.1 |

---

### 2F. Preserved Admin Security, Backend & Infrastructure Dependencies (`ADMIN-001` – `ADMIN-009`)

| ID | Requirement / Dependency | Scope | Status | Owner | Backend Dependency | Approval Requirement | Target Phase | Acceptance Criteria | Evidence | Verification Status |
|---|---|---|---|---|---|---|---|---|---|---|
| `ADMIN-001` | Staff Invitation Onboarding Acceptance (`accept-invite`) & Transactional Mailer Configuration | Admin | Backend Gap Preserved | Dev & Sadar | `POST /api/v1/admin/staff/accept-invite` + Resend/SMTP configured locally (`503 NOTIFICATIONS_NOT_CONFIGURED`) | Dev API contract | G / Pre-Staging | Invited staff (`active: false`) complete activation cleanly without manual SQL | `PHASE_9_6_ADMIN_CONTROL_SECURITY_REPORT.md` | Preserved Gap |
| `ADMIN-002` | Authenticated In-Session Password Change & Forced First-Login Password Rotation (`must_change_password`) | Admin | Backend Gap Preserved | Dev | `POST /api/v1/admin/auth/change-password` + session flag | Dev API contract | G / Security Hardening | Password rotation enforced without using Supabase password SQL hacks | Phase 9.6 Report | Preserved Gap |
| `ADMIN-003` | Per-Staff Active Session Inventory & Granular Single-Session Revocation | Admin | Backend Gap Preserved | Dev | `GET/DELETE /api/v1/admin/staff/:id/sessions` | Dev API contract | G / Security Hardening | Staff status suspension blocks requests immediately; UI shows honest gap notice | `SecuritySettingsSection.tsx` | Preserved Gap |
| `ADMIN-004` | Admin MFA / TOTP Enrollment & Verification UI (`mfaEnabled` currently read-only telemetry) | Admin | Telemetry Only | Dev & Sadar | TOTP enrollment QR, challenge verify, & Supabase MFA storage | Dev + Sadar | Future Security / v1.1 | No fake MFA toggle until live TOTP challenge exists | `StaffDetailDrawer.tsx` | Preserved Gap |
| `ADMIN-005` | Admin Staff Role Reassignment (`enableStaffRoleReassignment` gated `false`) | Admin | Gated v1.1 | Dev & Vishal | `PATCH /api/v1/admin/staff/:staffId/role` with last-OWNER & self-downgrade guards | v1.1 scope gate | Post-v1.0 | `StaffRolesContent` omits role dropdown when gated `false` | `v1ScopeAlignment.test.tsx` | Preserved Gate |
| `ADMIN-006` | Persistent Browser Store Settings & Operational Notification Preferences (`enableBrowserSettingsCrud` gated `false`) | Admin | Gated v1.1 (`Read-Only in v1.0`) | Dev & Sadar | `GET/PUT /api/v1/admin/settings` + `application_settings` / `notifications` DB schema | v1.1 scope gate | Post-v1.0 | `SettingsReadOnlyPolicyView` contains zero `<button type="submit">` elements | `SettingsPage.tsx`, `v1ScopeAlignment.test.tsx` | Verified |
| `ADMIN-007` | Live Backend Integration Health Telemetry Endpoint (`Supabase`, `Cashfree`, `Shiprocket`, `Cloudinary`, `Resend`, `Google Maps`) | Admin | Backend Gap Preserved | Dev | Authenticated `GET /api/v1/admin/system/health` exposing sanitized booleans/latencies only | Dev API contract | G / Staging Ops | UI never shows fake green `"Connected"` badges or raw secrets | `IntegrationStatusSection.tsx` | Verified |
| `ADMIN-008` | Server-Side Activity Logs Filtering, Pagination & Redacted CSV Export | Admin | Backend Gap Preserved | Dev | Server query params (`role`, `resourceType`, `action`, `from`, `to`, `cursor`) + `GET /api/v1/admin/logs/export` | Dev API contract | Post-v1.0 / Ops | Client redaction prevents leakage even if server snapshots contain secret keys | `ActivityLogsPage.tsx` | Client Verified |
| `ADMIN-009` | Deferred v1.1 Commerce Modules (`Customers CRM`, `VIP Loyalty`, `Style Gallery Moderation`, `Restock Demand`, `Lookbook CMS`, `Numeric Sizes`) | Admin | Gated v1.1 (`false` in `v1Scope.ts`) | Dev & Vishal | Backend CMS, Customer CRM, & Gallery persistence endpoints | Explicit v1.1 release approval | Post-v1.0 | All `V1_ADMIN_SCOPE` flags remain `false` by default in `v1.0` | `v1ScopeAlignment.test.tsx` | Verified |

---

## 3. Demo Removal and Real Implementation Tracker (Section 44.20)

| File / Component | Original Demo Content | What Was / Must Be Removed | Actual Replacement | Real Data Source | Backend Dependency | Verification Status | Remaining Gap |
|---|---|---|---|---|---|---|---|
| `apps/admin/src/context/AdminAuthContext.tsx` & `AdminStoreContext.tsx` | Dev role switcher & fixture catalog (`INITIAL_*`) | Disabled in Production (`!DEV && !__VIDEYA_PREVIEW_DEMO__`); must stay strictly gated behind QA flag | Real HttpOnly backend cookie auth (`/admin/auth/session`) + API fetches | `/api/v1/admin/*` | Requires running backend + Supabase | Admin Live Interceptor Verified (`401`/`403`/`503`) | Staging E2E pending |
| `apps/admin/src/components/staff/StaffDirectoryTable.tsx` | Fixture staff entries in QA preview | Zero fake stock photos/avatars | Monogram initials (`getStaffInitials`) + live normalized `fetchAdminStaffMembers()` | `GET /admin/staff` | Backend running | Verified in 9.6 | `accept-invite` pending BE |
| `apps/admin/src/pages/CustomersPage.tsx`, `DiscountsPage.tsx`, `HomepageEditorPage.tsx` | Interactive mock tabs on deferred v1.1 pages | Blocked by default in v1.0 & Production via `V1_ADMIN_SCOPE` | Clean `DeferredView` + DEV/Preview-only `?preview=qa` guard | Pending v1.1 APIs | `/admin/customers`, `/admin/discounts`, `/admin/homepage` | SSR + Production guard verified | Pending v1.1 BE contracts |
| `apps/customer` — **Navbar Member Access Drawer** | Combined Customer+Admin gateway headline, public Admin shortcut, demo preview CTA | Remove Admin Access Gateway, combined headline, & preview demo action | Clean Sign In / Create Account (Guest) + Real Profile/Initials/VIP/Routes/Red Logout (Auth) | `GET /api/v1/customer/profile`, `POST /api/v1/auth/logout` | Dev + Vishal layout approval | Planned (Phase B) | Awaiting Phase B Customer execution |
| `apps/customer` — **Auth / Login & Register Screens** | Admin Access tab, "Switch to Admin Access", `DEV PREVIEW (MOCK DATA)`, `PREVIEW CUSTOMER ACCOUNT (DEMO)` | Remove all Admin switcher controls & demo preview shortcuts | Clean Customer Sign In / Create Account + Forgot Password near password + Google Sign-In | `POST /api/v1/auth/login`, `/register`, `/recover` | Dev compatibility confirm + Vishal approval | Planned (Phase B) | Awaiting Phase B Customer execution |
| `apps/customer` — **Account Dashboard & Subpages** | Preview/mock customer name, avatar, fake order history, fake reviews, unverified contact badges | Remove all mock customer profile/orders/reviews/tracking fixtures from live path | Permanent preview UI layout populated exclusively by real customer orders, addresses, returns, reviews & empty states | `/api/v1/customer/*`, `/orders`, `/returns`, `/reviews` | Live DB seeded / authenticated user | Planned (Phase B & C) | Wishlists / Loyalty DB tables missing in V1.0 |

---

## 4. Section 58 Master Backlog Completeness Cross-Reference Gate

| Required Section 58 Verification Item | Mapped Backlog ID(s) | Present & Verified in Document |
|---|---|---|
| Both-app demo removal | `DEMO-001`, `DEMO-002`, `DEMO-003` | Yes |
| Demo removal tracker | `DEMO-005` & Section 3 Tracker Table | Yes |
| Existing right Member Access drawer | `AUTH-001`, `AUTH-004` | Yes |
| Guest Sign In / Create Account | `AUTH-001` | Yes |
| Forgot Password placement | `AUTH-003` | Yes |
| Removal of all public Admin shortcuts | `AUTH-002`, `AUTH-005` | Yes |
| Removal of public demo preview | `DEMO-002`, `DEMO-004`, `AUTH-002` | Yes |
| Existing real account design | `ACCOUNT-001` | Yes |
| Collapsible left sidebar | `ACCOUNT-002` | Yes |
| Red Logout | `AUTH-004`, `ACCOUNT-002` | Yes |
| Real identity and verification | `ACCOUNT-001`, `ACCOUNT-003` | Yes |
| Google Maps address selection | `MAPS-001`, `MAPS-002`, `MAPS-003` | Yes |
| Customer / Admin review sync | `REVIEWS-001`, `REVIEWS-002`, `REVIEWS-003` | Yes |
| Actual returns / refunds timeline | `RETURNS-001`, `RETURNS-002` | Yes |
| VIP membership badge | `VIP-001`, `VIP-002`, `VIP-003`, `VIP-004` | Yes |
| Payment animation | `PAYMENT-001`, `PAYMENT-004` | Yes |
| Invoice animation | `PAYMENT-002` | Yes |
| Dev chat reference request | `PAYMENT-003` | Yes |
| Customer settings-only theme | `THEME-002` | Yes |
| Admin header theme toggle | `THEME-003` | Yes |
| Default Light theme | `THEME-001` | Yes |
| System appearance | `THEME-001`, `THEME-004`, `THEME-005`, `THEME-006` | Yes |
| Independent Liquid Glass | `GLASS-001` | Yes |
| Glass support in both Light and Dark | `GLASS-001`, `GLASS-004` | Yes |
| Default Liquid Glass OFF | `GLASS-001` | Yes |
| Reference-library compatibility prototype | `GLASS-003` | Yes |
| Selective premium controls | `GLASS-002`, `GLASS-004`, `GLASS-005`, `GLASS-006` | Yes |
| All-device optimization | `RESP-001`, `RESP-002` | Yes |
| Physical-device versus emulated QA | `RESP-003` | Yes |
| No unauthorized merge or deployment | Roadmap Correction Notice + Section 1 Roadmap (`Stage G`) | Yes |
