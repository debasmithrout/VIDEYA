# VIDEYA — MASTER FRONTEND & INTEGRATION BACKLOG

**Maintained by:** Vishal (Frontend UI/UX & Integration)
**Repository:** `https://github.com/debasmithrout/VIDEYA.git`
**Branch:** `feature/fe-stylish-3d-winterwear`
**Closure baseline** 442020d · [Current verification](VIDEYA_FRONTEND_CLOSURE_REPORT.md) · [Proposed integration contracts](VIDEYA_FRONTEND_CONTRACT_HANDOFF.md)
**Detailed File-Level Demo Tracker:** [`apps/customer/docs/VIDEYA_DEMO_REMOVAL_REAL_IMPLEMENTATION_TRACKER.md`](../../customer/docs/VIDEYA_DEMO_REMOVAL_REAL_IMPLEMENTATION_TRACKER.md) (`DR-001`–`DR-042`)
**Stage C Contract Matrix:** [`apps/customer/docs/STAGE_C_CONNECTED_FEATURES_CONTRACT_MATRIX.md`](../../customer/docs/STAGE_C_CONNECTED_FEATURES_CONTRACT_MATRIX.md)
**Stage D Compatibility Matrix:** [`apps/customer/docs/STAGE_D_LIQUID_GLASS_COMPATIBILITY_MATRIX.md`](../../customer/docs/STAGE_D_LIQUID_GLASS_COMPATIBILITY_MATRIX.md)
**Stage D Role-Specific Admin UI Audit:** [`apps/admin/docs/VIDEYA_ROLE_SPECIFIC_ADMIN_UI_AUDIT.md`](./VIDEYA_ROLE_SPECIFIC_ADMIN_UI_AUDIT.md)
**Stage C Report:** [`apps/customer/STAGE_C_CONNECTED_CUSTOMER_FEATURES_REPORT.md`](../../customer/STAGE_C_CONNECTED_CUSTOMER_FEATURES_REPORT.md)

> Frontend preparation and Preview only. Earlier audits are historical. Stage E remains on hold. Live publishing, generation, support operations, transactions, integration merges and production launch remain gated.

---

## Allowed Requirement Status Taxonomy
`IMPLEMENTED` · `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` · `PARTIALLY_IMPLEMENTED` · `BLOCKED_BACKEND` · `BLOCKED_PROVIDER` · `BLOCKED_SCHEMA` · `AWAITING_OWNER_APPROVAL` · `AWAITING_DEV_CHAT_REPLY` · `AWAITING_SADAR_CHAT_REPLY` · `DEFERRED_TO_APPROVED_STAGE` · `NOT_TESTED`

---

## 1. Complete Approved Execution Roadmap (Stages A–G)

| Stage | Milestone | Scope & Primary Focus | Status / Authorization |
|---|---|---|---|
| **A** | **Phase 9.6.1** | Admin Merchandising & Campaign Control Center (`Collections & Drops`, `Pre-Orders`, `Discounts`, `Homepage Editor`, Backlog Correction) | **Completed** (`7c746ec5`) — Frontend-only (`apps/admin/**`) |
| **B** | **Customer Experience Refinement** | Both-app demo cleanup, full catalog/merchandising fixture isolation, Vercel Preview demo-flag removal, Member Access drawer, Customer-only Auth UI, real Account dashboard, collapsible sidebar + mobile drawer, red Logout | **Owner Approved & Delivered** (`410c5da` + `435bcdc`) |
| **C** | **Connected Customer Features** | Hosted Preview bug fixes (`HOSTED-001..002`), Saved Addresses (`Select from Google Maps` + delete confirm + `/default` route), lazy Google Maps safety helper (`BLOCKED_PROVIDER`), Customer/Admin review `officialResponse` & filter, Returns search/13-state filter/empty timeline/refund labels, live-ready VIP Pass, Customization & Gemini AI Studio backlog expansion (`CUSTOM-001..003`, `AI-001..009`) | **Completed Frontend (`b116e12`) / Live E2E Pending** — `MAPS-001`, `VIP-001`, `AUTH-006`, `ACCOUNT-004` remain honestly blocked on Dev/Sadar |
| **D** | **Appearance, Glass, Admin Login & Reconciliation** | Customer (`Account Settings -> General -> Appearance`) & Admin (Header toggle + Settings) `Light / Dark / System` theme (default `Light`), independent Customer **Liquid Glass** (`OFF` by default; compatible clean-room CSS/capability layer), **Admin Login redesign (`LOGIN-001..007`)**, read-only 6-role UI audit (`ROLE-001..006`), complete Customer Support registry (`SUPPORT-001..018`), Master Backlog reconciliation | Customer and Admin appearance delivered. D.1 measured. Admin Glass still awaits owner approval. |
| **E** | **Payment & Invoice Motion** | Backend-confirmed payment success animation (`POST /api/v1/checkout/payments/verify`) & invoice-generation motion sequence | `AWAITING_DEV_CHAT_REPLY` · ON HOLD pending references and explicit approval |
| **CM** | **Admin Customization Center & Gemini AI Studio** | Dedicated `Customization` Admin section reusing `HomepageEditorPage` (`/homepage-editor`), Hero/Banners, Deals, Campaigns, Collections & Drops, Lookbook, Editorial Content, **Gemini AI Studio** (backend-mediated draft generation + human publish approval), Preview & Publishing History | `PARTIALLY_IMPLEMENTED` · manual draft and preflight only. Server publishing and generation blocked. |
| **F** | **Phase 9.7** | Complete multi-device optimization (`320px`–`3840px`, Android/iPhone/tablet/laptop/desktop/ultrawide/TV/4K, portrait/landscape, touch/pointer/keyboard, performance, accessibility, full regression, physical devices where available) | Browser matrix complete. Physical/device-specific QA pending. |
| **G** | **Live Integration Readiness** | Controlled live end-to-end backend, Supabase RLS/migrations, & external provider connectivity verification + separately approved branch integration | Static review and Preview routing complete. Live authorization and integration pending. |
| **R** | Admin workspaces | Five original roles, existing V1 permission map | UI delivered. Live role verification pending. |
| **CS** | Customer and Admin Support | Order ownership, AI safety, escalation, consent, queue and audit | `PARTIALLY_IMPLEMENTED` · protected help and isolated desk. Live support and new role blocked. |

---

## 2. Individually Tracked Master Requirements Registry (`142` IDs — All `111` Prior IDs Preserved Un-renumbered + `31` Stage D Additions: `LOGIN-001..007`, `ROLE-001..006`, `SUPPORT-001..018`)

### 2A. Demo Cleanup & Fixture Isolation (`DEMO-001` – `DEMO-005`)

| ID | Requirement | Scope | Status | Owner | Backend Dependency | Approval Requirement | Target Stage | Acceptance Criteria | Evidence | Remaining Action |
|---|---|---|---|---|---|---|---|---|---|---|
| `DEMO-001` | Remove demo profile photos, fictional identities, fake orders/history/reviews/metrics/notifications/tracking, and unverified media presented as real from Customer & Admin live UIs | Both | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | Vishal | Live `/api/v1/*` endpoints active | Vishal visual review | B | Zero fictional personas/metrics in normal or production builds | `DR-001..DR-027`, Stage B reports & CDP checks | Live backend DB E2E (Stage G) |
| `DEMO-002` | Remove ALL public demo-entry controls and public demo account preview buttons from Customer & Admin UIs | Both | `IMPLEMENTED` | Vishal | Cookie auth endpoints active | Complete | B | Zero `"Preview Customer Account (Demo)"` / `"Preview Admin Fixtures (Demo / Mock)"` buttons reachable in normal/production UI | `AuthPage.tsx`, `CheckoutPage.tsx`, `AdminLoginPage.tsx`, Stage B unit tests | Vishal visual sign-off |
| `DEMO-003` | Replace removed demo blocks with real backend data or honest loading / empty / error / unavailable states | Both | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | Vishal | Validated backend error envelopes (`401`/`403`/`503`) | Dev contract parity | B | Zero silent fallback from failed live API to fixtures; zero misleading `0`s | `AdminLayout.tsx`, `CustomerAccountPage.tsx`, `customerProfileService.ts` | Live backend E2E (Stage G) |
| `DEMO-004` | Isolate automated-test & opt-in QA fixtures so `?preview=qa`, query params, `localStorage`, and env flags NEVER activate demo auth in production | Both | `IMPLEMENTED` | Vishal | Vite compile-time `DEV \|\| __VIDEYA_PREVIEW_DEMO__` + explicit env opt-in | Security gate | B | Production `isCustomerQaFixtureModeEnabled()` and `isDevFixtureModeEnabled()` return `false` | `qaFixtureMode.ts`, `adminApiClient.ts`, `stageBCustomerRefinement.test.tsx`, `stageBDemoIsolation.test.tsx` | None |
| `DEMO-005` | Maintain file-level Demo Removal & Real Implementation Tracker alongside Master Backlog | Both | `IMPLEMENTED` | Vishal | None | Complete | B | Every concrete demo finding mapped in `DR-001..DR-027` | `apps/customer/docs/VIDEYA_DEMO_REMOVAL_REAL_IMPLEMENTATION_TRACKER.md` | Keep updated as Stage C–G land |

---

### 2B. Member Access Drawer & Customer Auth (`AUTH-001` – `AUTH-006`)

| ID | Requirement | Scope | Status | Owner | Backend Dependency | Approval Requirement | Target Stage | Acceptance Criteria | Evidence | Remaining Action |
|---|---|---|---|---|---|---|---|---|---|---|
| `AUTH-001` | Preserve & upgrade existing right-side **Member Access** slide-in drawer (Guest: official emblem, concise welcome, `Sign In` + `Create Account`) | Customer | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | Vishal | `POST /api/v1/auth/login`, `/register` | **Vishal Approved (Stage B)** — Dev chat reply pending | B | Right slide-in UX preserved; zero redundant technical copy | `StorefrontDrawers.tsx`, `stage-b/` screenshots | Live backend auth E2E + Dev reply |
| `AUTH-002` | Remove ALL public Customer-to-Admin gateways (`Admin Access` tab, `"Switch to Admin Access"`, `/admin-access` route, `"Admin Access Gateway"`, combined Customer+Admin headlines) | Customer | `IMPLEMENTED` | Vishal | Separate Admin `/login` on `:5174` isolated from `:5173` | Dev confirmation | B | Zero Admin routes/links in Customer app (`404` on `/admin-access`) | `App.tsx`, `AuthPage.tsx`, `StorefrontDrawers.tsx`, `authService.ts`, `stageBCustomerRefinement.test.tsx` | Await Dev chat confirm (`AWAITING_DEV_CHAT_REPLY`) |
| `AUTH-003` | Place `Forgot Password?` cleanly near/below password field on Login form (remove redundant tab), preserving existing recovery screen | Customer | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | Vishal | `POST /api/v1/auth/forgot-password`, `/reset-password` | **Vishal Approved (Stage B)** — Dev chat reply pending | B | Single clean link near password; `/forgot-password` reuses `ForgotPasswordPanel` | `AuthPage.tsx`, `ForgotPasswordPanel.tsx` | Verify recovery mail and reset with Dev |
| `AUTH-004` | Authenticated right-side Member Access drawer: real avatar or initials, real name/email, conditional verified VIP badge, 9 account shortcuts, red `Logout` | Customer | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | Vishal | `/api/v1/auth/session`, `/auth/logout`, `/customer/profile` | Vishal UI check | B | Real avatar/initials only; `Logout` requires server confirmation (`200`/`401`) with error handling & double-submit guard | `StorefrontDrawers.tsx`, `CustomerAuthContext.tsx` | Live signed-in E2E (Stage G) |
| `AUTH-005` | Server-enforced Customer/Admin cookie & RBAC isolation (UX link removal never substitutes for backend RBAC) | Both | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | Dev & Vishal | HttpOnly cookies + `requireCustomerAuth` / `requireAdminAuth` | Security review | Ongoing | `401`/`403` enforced server-side regardless of URL navigation | Backend `routes.ts` audit + Admin CDP checks | Combined live E2E (Stage G) |
| `AUTH-006` | *(Stage B Discovery)* Google Sign-In / OAuth endpoint & UI integration | Customer | `BLOCKED_BACKEND` | Dev | Absent from `backend/src/modules/customer-auth/routes.ts` and `apps/customer/src` | Dev chat confirmation | C / Future | Do not render nonfunctional Google button until backend OAuth route exists | Read-only backend route audit | Confirm with Dev in chat |

---

### 2C. Real Customer Account Dashboard & Connected Features (`ACCOUNT-001`–`ACCOUNT-005`, `MAPS-001`–`MAPS-003`, `REVIEWS-001`–`REVIEWS-003`, `RETURNS-001`–`RETURNS-002`, `VIP-001`–`VIP-004`)

| ID | Requirement | Scope | Status | Owner | Backend Dependency | Approval Requirement | Target Stage | Acceptance Criteria | Evidence | Remaining Action |
|---|---|---|---|---|---|---|---|---|---|---|
| `ACCOUNT-001` | Convert approved preview `/account` design permanently into real authenticated Customer Dashboard (Overview, Profile, Orders, Wishlist, Saved Addresses, Reviews, Returns, VIP Pass, Settings) | Customer | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | Vishal | `/api/v1/customer/profile`, `/overview`, `/orders`, `/addresses`, `/returns`, `/reviews` | Vishal visual check | B | Preserves dark-left + white-card reference with zero fictional identity | `CustomerAccountPage.tsx`, `stage-b/` screenshots | Live signed-in E2E (Stage G) |
| `ACCOUNT-002` | Collapsible left account sidebar (`256px` / `72px` icon rail + tooltips + red `Logout`) & separate mobile left-side slide-in drawer (`data-drawer="account-left"`, scroll lock, Escape, focus trap) | Customer | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | Vishal | None | **Vishal Approved (Stage B)** | B | Distinct from right Member Access drawer; smooth collapse & mobile drawer | `AccountShellLayout.tsx`, `stageBCustomerRefinement.test.tsx`, 12-viewport CDP | Live signed-in E2E (Stage G) |
| `ACCOUNT-003` | Surface real contact verification flags (`emailVerified`, `mobileVerified`) without inferring verification from field presence | Customer | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | Vishal & Dev | `CustomerProfileDtoSchema` + `POST /auth/verify-contact` | Dev parity | B | Exact boolean badges (`Verified` vs `Verification Pending`) | `CustomerAccountPage.tsx` | Live OTP provider verification (Sadar) |
| `ACCOUNT-004` | Cloud Wishlist persistence (`localStorage` retained cleanly in v1.0) | Both | `BLOCKED_SCHEMA` | Sadar & Dev | No `wishlist` module in `backend/src/modules/` or `public.wishlists` in v1.0 DB | Sadar schema decision | C / v1.1 | Honest `localStorage` disclosure on `/account/wishlist` | `CustomerWishlistPage.tsx`, backend route scan | Await Sadar chat reply |
| `ACCOUNT-005` | *(Stage B Discovery)* Safe double-submit-guarded Logout with honest error reporting (both Customer & Admin) | Both | `IMPLEMENTED` | Vishal | `POST /api/v1/auth/logout`, `POST /api/v1/admin/auth/logout` | Complete | B | Never displays logout success on network/5xx error; clears cleanly on `200`/`401` | `CustomerAuthContext.tsx`, `AdminAuthContext.tsx`, Stage B unit tests | Live cookie logout E2E (Stage G) |
| `MAPS-001` | Customer Saved Addresses: `"Select from Google Maps"` + pin/geolocation + reverse geocode + editable auto-fill + manual fallback | Customer | `BLOCKED_PROVIDER` | Vishal, Sadar & Dev | Lazy `googleMapsProvider.ts` implemented; no approved `VITE_GOOGLE_MAPS_API_KEY` or Places/Geocoding billing policy | Dev & Sadar chat reply | C | Manual entry + delete confirm + `PATCH /:id/default` working; zero fake map pins | `CustomerAddressesPage.tsx`, `AddressFormModal.tsx`, `googleMapsProvider.ts` | Await Sadar browser-key/quota policy & Dev reply |
| `MAPS-002` | Separate tracking of Customer address picker vs Admin shipment/courier maps & Shiprocket live GPS telemetry | Both | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | Vishal, Dev & Sadar | Verified `GET /api/v1/admin/shipments` omits GPS; `ShipmentDetailDrawer.tsx` displays honest unavailable notice | Dev & Sadar reply | C | Never conflate address picker with courier GPS | `ShipmentDetailDrawer.tsx` (`data-testid="shipping-map-unavailable"`) | Await courier telemetry spec |
| `MAPS-003` | Saved address creation/edit/default persistence flowing cleanly into Checkout quote address selection | Customer | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | Vishal & Dev | `/api/v1/customer/addresses`, `PATCH /:id/default`, `/checkout/quote` | Backend E2E | C / G | Saved PIN/coords flow into server quote | `CustomerAddressesPage.tsx`, `customerAddressService.ts`, `CheckoutPage.tsx` | Live E2E (Stage G) |
| `REVIEWS-001` | Full Customer ↔ Backend ↔ Admin Review Moderation sync (submit → persist → moderate → official reply → publish) | Both | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | Dev & Vishal | Shared `id` + `officialResponse` now rendered on Customer `My Reviews` & PDP; live cross-app DB E2E pending | None | C | Matching record IDs, moderation status, and official responses across both apps | `AccountReviewsPage.tsx`, `ProductReviewsSection.tsx`, `stageCConnectedFeatures.test.tsx` | Live backend DB sync (Stage G) |
| `REVIEWS-002` | Signed Cloudinary media upload for customer review photos & Admin moderation visibility | Both | `BLOCKED_PROVIDER` | Sadar & Dev | Staging Cloudinary env vars (`reviews/media/sign` + `confirm`) | Sadar provider check | C | Real signed upload URL; honest error if unconfigured | `reviewsService.ts` | Await Sadar staging readiness |
| `REVIEWS-003` | Customer `My Reviews` moderation status display (`Published`, `Pending Moderation`, `Submitted`, `Rejected`, `Hidden`, official response, filter chips) | Customer | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | Vishal | `GET /api/v1/customer/reviews` | Dev route confirmation | C | Zero fabricated ratings or statuses | `AccountReviewsPage.tsx`, `stageCConnectedFeatures.test.tsx` | Live E2E (Stage G) |
| `RETURNS-001` | Customer full 13-state authoritative return & refund timeline matching backend state machine + search/status filter + honest empty-timeline notice | Customer | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | Vishal & Dev | Verified all 13 Title-Case states match `backend/src/modules/returns/types.ts` | Backend sync | C | Zero fabricated timeline steps; distinguishes Refund Pending vs Completed vs Failed | `CustomerReturnsPage.tsx`, `stageCConnectedFeatures.test.tsx` | Live E2E (Stage G) |
| `RETURNS-002` | Honest Failed / Rejected / Pending / Unavailable courier & Cashfree refund states | Both | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | Vishal | Cashfree refund & Shiprocket reverse pickup routes | None | C | `503`/`409`/`422` errors surfaced cleanly | `CustomerReturnsPage.tsx`, Phase 9.5 Admin verified | Live provider E2E (Stage G) |
| `VIP-001` | Backend-authoritative VIP membership badge in Member Access drawer, Account overview, & live-ready VIP Pass page (zero-order accounts get standard experience) | Customer | `BLOCKED_BACKEND` | Dev & Vishal | Re-verified `CustomerOverviewDtoSchema` still lacks `vipTier`; `CustomerVipPlaceholderPage` now reads live overview without fabricating tiers | Dev confirmation | C | Zero client-side VIP calculation | `AccountSubSectionPage.tsx`, `customerProfileService.ts`, `stageCConnectedFeatures.test.tsx` | Await Dev chat reply |
| `VIP-002` | Planned tier spec preserved strictly server-side (`Regular 1–4`, `Loyal 5–9`, `Elite 10–19`, `VIP 20+` delivered non-refunded orders; cancelled/refunded excluded) | Both | `AWAITING_DEV_CHAT_REPLY` | Dev | Server aggregation SQL / service | Dev + Business approval | C | No client progression, no paid subscription | `AccountSubSectionPage.tsx` | Await Dev reply |
| `VIP-003` | Unapproved 60-day inactivity expiration rule remains DISABLED unless explicitly approved | Both | `DEFERRED_TO_APPROVED_STAGE` | Dev & Owner | Policy confirmation | Owner + Dev approval | C | Not active | `AccountSubSectionPage.tsx` | On hold |
| `VIP-004` | Preserve `V1_ADMIN_SCOPE.enableVipLoyaltyCenter = false` until Admin CRM & VIP backend launch | Admin | `IMPLEMENTED` | Vishal | `/api/v1/admin/customers` & VIP APIs | v1.1 gate | Ongoing | Production hides `/customers` & `/loyalty` | `v1Scope.ts`, `stageBDemoIsolation.test.tsx` | None |

---

### 2D. Payment & Invoice Motion (`PAYMENT-001`–`PAYMENT-005`) + Appearance (`THEME-001`–`THEME-006`, `GLASS-001`–`GLASS-006`)

*(Corrected section range: `GLASS-001`–`GLASS-006` matches actual entries cleanly.)*

| ID | Requirement | Scope | Status | Owner | Backend Dependency | Approval Requirement | Target Stage | Acceptance Criteria | Evidence | Remaining Action |
|---|---|---|---|---|---|---|---|---|---|---|
| `PAYMENT-001` | Backend-confirmed Payment Success animation (never triggered by SDK callback, timer, or redirect URL alone) | Customer | `AWAITING_DEV_CHAT_REPLY` | Vishal & Dev | `POST /api/v1/checkout/payments/verify` + Dev animation ref | ON HOLD · Dev references and owner approval required | E | Reduced-motion & failed/pending/cancelled states handled | Read-only `payments/routes.ts` audit | Dev must share animation reference |
| `PAYMENT-002` | Invoice-generation animation → real Invoice Ready → download/track order CTA | Customer | `AWAITING_DEV_CHAT_REPLY` | Vishal & Dev | `/api/v1/customer/orders/:orderId/invoice` status & data | ON HOLD · Dev references and owner approval required | E | Never fakes ready invoice while pending | `orders/routes.ts` audit | Await Dev reference & retry spec |
| `PAYMENT-003` | Formal Chat Request to Dev for agreed payment/invoice animation reference & polling endpoints | Both | `AWAITING_DEV_CHAT_REPLY` | Dev | Shared project chat response | ON HOLD · Dev references and owner approval required | Stage E on hold | Written reference posted in chat | Stage B Report §31 | Await Dev reply |
| `PAYMENT-004` | Preserve Cashfree server-side pricing, GST calculation, & webhook authorization | Both | `IMPLEMENTED` | Dev | Existing `checkout` & `payments` routes | Cashfree activation | Ongoing | Zero client tax/total authority | `checkout/routes.ts`, `payments/routes.ts` | Live sandbox E2E (Stage G) |
| `PAYMENT-005` | *(Stage B Correction)* Reconcile outdated `/payments/cashfree/verify` doc assumption against authoritative `POST /api/v1/checkout/payments/verify` | Both | `IMPLEMENTED` | Vishal & Dev | Verified in `backend/src/modules/payments/routes.ts` line 80 | Dev confirmation | B / E | Backlog & Stage B report reference real route | `payments/routes.ts` read-only audit | Confirm with Dev in chat |
| `THEME-001` | Light / Dark / System Theme support across Customer & Admin, defaulting to **Light / White** (never auto-dark on first visit) | Both | `IMPLEMENTED` | Vishal | Optional cross-device sync later; safe local device preference | Approved (Stage D) | D | Fresh visit loads `Light` even on dark OS, without startup flash | `ThemeContext.tsx`, `AdminThemeContext.tsx`, `index.html` boot scripts | Visual sign-off & hosted Preview check |
| `THEME-002` | Customer Theme selector strictly inside `Account Settings -> General -> Appearance / Theme` (NO public navbar toggle) | Customer | `IMPLEMENTED` | Vishal | Local `videya_customer_theme` storage | Approved (Stage D) | D | Settings-only accessible `radiogroup`; zero toggle in `Navbar.tsx` | `AccountSubSectionPage.tsx`, `Navbar.tsx`, Stage D unit tests | Hosted Preview check |
| `THEME-003` | Admin compact Sun/Moon quick toggle in Header + full `Light / Dark / System` selector in Settings | Admin | `IMPLEMENTED` | Vishal | Independent `videya_admin_theme` key | Approved (Stage D) | D | Header toggle syncs cleanly with Settings selector; independent from Customer | `AdminLayout.tsx`, `GeneralSettingsSection.tsx`, `SettingsPage.tsx` | Hosted Preview check |
| `THEME-004` | Dynamic `prefers-color-scheme` tracking when `System` selected + reload persistence + zero FOUC | Both | `IMPLEMENTED` | Vishal | `matchMedia` listener with cleanup + inline boot script | Approved (Stage D) | D | Live OS toggle updates UI immediately only when `system` chosen | `ThemeContext.tsx`, `AdminThemeContext.tsx`, `index.html` | Stage D unit tests + CDP QA |
| `THEME-005` | Dark-aware charts, tables, forms, dialogs, icons, nav, & focus states meeting AA contrast | Both | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | Vishal | Token audit | Vishal visual QA | D | Accessible contrast in Light & Dark across both apps | `theme.css`, `dark-theme.css`, `stage-d/` screenshots | Live authenticated multi-route visual check |
| `THEME-006` | Preserve intentional AFTER DARK hero & White 3D Runway regardless of Light/Dark mode | Customer | `IMPLEMENTED` | Vishal | CSS isolation | Brand rule | D | 3D Runway (`#lookbook-studio`) stays crisp white even in Dark mode | `theme.css`, `stage-d/` screenshots | Stage D visual confirmation |
| `GLASS-001` | Optional independent **Liquid Glass** experience (`6` modes: `{Light, Dark, System} × {Standard, Liquid Glass}`, default **Light + OFF**) | Customer (Approved) / Admin (`AWAITING_OWNER_APPROVAL`) | `IMPLEMENTED` *(Customer)* / `AWAITING_OWNER_APPROVAL` *(Admin)* | Vishal | Clean-room CSS + capability layer (`bilalgursen/liquid-glass` audited) | Admin glass NOT enabled pending Vishal approval | D | Turning OFF leaves baseline UI untouched; zero Admin glass switch | [Closure](VIDEYA_FRONTEND_CLOSURE_REPORT.md) · [D.2](../../customer/STAGE_D_2_LIQUID_GLASS_FINAL_REPORT.md) | Confirm physical hardware behavior and accessibility with Vishal |
| `GLASS-002` | Customer control path: `Account Settings -> General -> Appearance -> Liquid Glass Experience` | Customer | `IMPLEMENTED` | Vishal | Local `videya_customer_liquid_glass` storage | Approved (Stage D) | D | Settings-only `role="switch"` toggle, OFF by default | [Closure](VIDEYA_FRONTEND_CLOSURE_REPORT.md) · [D.2](../../customer/STAGE_D_2_LIQUID_GLASS_FINAL_REPORT.md) | Confirm physical hardware behavior and accessibility with Vishal |
| `GLASS-003` | Pre-implementation compatibility prototype (VIDEYA React `18.3` / Tailwind `3.4` / Vite `6` vs reference repo React `19` / Tailwind `4` / WebGL2 + license check) | Both | `IMPLEMENTED` | Vishal | Audited MIT license, peers & SVG `feDisplacementMap` text-blur issue | Technical pass complete | D | Zero major version upgrades; zero new vendor deps | [Closure](VIDEYA_FRONTEND_CLOSURE_REPORT.md) · [D.2](../../customer/STAGE_D_2_LIQUID_GLASS_FINAL_REPORT.md) | Confirm physical hardware behavior and accessibility with Vishal |
| `GLASS-004` | Selective premium surfaces (`Navbar`, `Search`, `Buttons`, `Tabs`, `Toggles`, `Member Access Drawer`, `Bag`, `Quick View`, `Dialogs`, `Popovers`, `Toasts`) — NEVER on product photos, descriptions, checkout fields, invoices, dense Admin tables, or white 3D runway | Customer | `PARTIALLY_IMPLEMENTED` | Vishal | Hardware/perf budget check | Vishal visual review | D | Electric Blue & readability preserved; `[data-invoice-paper="true"]` & `#lookbook-studio` unblurred | [Closure](VIDEYA_FRONTEND_CLOSURE_REPORT.md) · [D.2](../../customer/STAGE_D_2_LIQUID_GLASS_FINAL_REPORT.md) | Confirm physical hardware behavior and accessibility with Vishal |
| `GLASS-005` | Map only suitable reference-repo components to genuine VIDEYA interactions (no widget bloat) | Customer | `PARTIALLY_IMPLEMENTED` | Vishal | Component audit | Vishal review | D | Clean mapped component matrix | [Closure](VIDEYA_FRONTEND_CLOSURE_REPORT.md) · [D.2](../../customer/STAGE_D_2_LIQUID_GLASS_FINAL_REPORT.md) | Confirm physical hardware behavior and accessibility with Vishal |
| `GLASS-006` | Runtime capability fallbacks (non-WebGL2, low frame timing, `prefers-reduced-motion`, context loss — never brand/price heuristics) | Both | `PARTIALLY_IMPLEMENTED` | Vishal | Lazy dynamic `import('@/lib/liquidGlass')` + ephemeral WebGL2 probe | Engineering invariant | D | Graceful `enhanced-css` / `simplified-css` / `solid-fallback`; zero RAF loop | [Closure](VIDEYA_FRONTEND_CLOSURE_REPORT.md) · [D.2](../../customer/STAGE_D_2_LIQUID_GLASS_FINAL_REPORT.md) | Confirm physical hardware behavior and accessibility with Vishal |

---

No `testing` branch merge is authorized.

### 2E. Phase 9.6.1 — Merchandising & Campaign Control Center (`MERCH-001`–`MERCH-006`), Multi-Device (`RESP-001`–`RESP-004`) & Module Inventory (`QA-001`)

*(Corrected section ranges: `RESP-001`–`RESP-004` and `QA-001` match actual entries cleanly.)*

| ID | Requirement | Scope | Status | Owner | Backend Dependency | Approval Requirement | Target Stage | Acceptance Criteria | Evidence | Remaining Action |
|---|---|---|---|---|---|---|---|---|---|---|
| `MERCH-001` | Collections Management Light Command Center redesign & non-optimistic API flow | Admin | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | Vishal | `/admin/collections`, `/activate`, `/archive` | Complete (Stage A) | A | Zero fake photos, locked slug on edit | `CollectionsDropsPage.tsx`, `7c746ec5` | Live DB E2E (Stage G) |
| `MERCH-002` | Collection product ordering (`PUT /admin/collections/:id/products`) with duplicate guard & keyboard Up/Down | Admin | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | Vishal | `PUT /admin/collections/:id/products` | Complete (Stage A) | A | Ordered array preserved | `CollectionProductSelector.tsx` | Live DB E2E (Stage G) |
| `MERCH-003` | Drops & Sequential Release Windows IST + `POST /admin/drops/:id/evaluate-schedule` | Admin | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | Vishal | `/admin/drops`, `/evaluate-schedule` | Complete (Stage A) | A | Zero local-clock auto-publish | `src/components/drops/*` | Live DB E2E (Stage G) |
| `MERCH-004` | Pre-Orders Workspace (`8` states, masked `/customers`, isolated quota/book value) | Admin | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | Vishal | `/admin/pre-orders/*`, `/customers` | Complete (Stage A) | A | Distinct from ready stock & cash collected | `PreOrdersPage.tsx`, `src/components/preorders/*` | Live DB E2E (Stage G) |
| `MERCH-005` | Discounts & Promotions redesign keeping `V1_ADMIN_SCOPE.enableDiscountsCrud = false` default | Admin | `IMPLEMENTED` | Vishal | Pending `/admin/discounts` in v1.1 | Production lock | A | `?preview=qa` blocked in production | `DiscountsPage.tsx`, `stageBDemoIsolation.test.tsx` | v1.1 backend |
| `MERCH-006` | Homepage & Campaign Studio keeping `enableHomepageCms = false` & `enableLookbookCms = false` + locked Customer order `1–4` | Admin | `IMPLEMENTED` | Vishal | Pending `/admin/homepage` in v1.1 | Production lock | A | Customer homepage untouched | `HomepageEditorPage.tsx` | v1.1 backend |
| `RESP-001` | Customer full multi-device optimization (`320px`–`3840px`: small/large Android, iPhone safe areas/Safari, iPad/tablets, laptop, desktop, ultrawide, FHD, TV, 4K; portrait/landscape, touch/pointer/keyboard) | Customer | `PARTIALLY_IMPLEMENTED` | Vishal | None | Browser QA completed | F | Fluid typography/containers, 0 overflow, responsive animations | [Customer Stage F](../../customer/STAGE_F_CUSTOMER_RESPONSIVE_QA_REPORT.md) | Verify physical devices and live content |
| `RESP-002` | Admin desktop-first browser checks at 20 viewport sizes | Admin | `PARTIALLY_IMPLEMENTED` | Vishal | None | Browser QA completed | F | Baseline mobile usable; advanced mobile Admin polish awaits approval | [Admin Stage F](../STAGE_F_ADMIN_RESPONSIVE_QA_REPORT.md) | Verify physical devices and live content |
| `RESP-003` | Clear distinction between headless Chromium/Edge emulation vs real physical-device QA | Both | `IMPLEMENTED` | Vishal | None | Documentation invariant | Ongoing | Never claim physical iOS Safari/Android tests from CDP emulation | All Phase 8.3–Stage B reports | Run physical device QA in Phase 9.7 |
| `RESP-004` | *(Stage B Backlog Item)* Monitor & verify previously noted narrow-screen Admin Dashboard overflow at `< 360px` | Admin | `IMPLEMENTED` | Vishal | None | Browser QA completed | F | Zero horizontal overflow at `320x568` without redesigning Dashboard | [Admin Stage F](../STAGE_F_ADMIN_RESPONSIVE_QA_REPORT.md) | No reproduction on five dashboards at 320 px. Monitor live data. |
| `QA-001` | Remaining Admin Module Inventory (`Style Gallery`, `Restock Demand`, `Lookbook CMS`, `Email/Invoice CMS`, `Customer Support`) | Admin | `IMPLEMENTED` | Vishal | Separate backend/Sadar schemas for Email CMS & Support | Out of v1.0 | A | Accurately classified without unapproved expansion | `PHASE_9_6_1_MERCHANDISING_CONTROL_REPORT.md` §11 | None |

---

### 2F. Preserved Admin Security, Backend & Infrastructure Dependencies (`ADMIN-001` – `ADMIN-009`)

| ID | Requirement / Dependency | Scope | Status | Owner | Backend Dependency | Approval Requirement | Target Stage | Acceptance Criteria | Evidence | Remaining Action |
|---|---|---|---|---|---|---|---|---|---|---|
| `ADMIN-001` | Staff Invitation Onboarding (`accept-invite`) & Transactional Mailer Configuration | Admin | `BLOCKED_BACKEND` | Dev & Sadar | `POST /api/v1/admin/staff/accept-invite` + Resend/SMTP (`503 NOTIFICATIONS_NOT_CONFIGURED`) | Dev contract | G | Invited staff activate cleanly without manual SQL | Phase 9.6 Report | Await Dev & Sadar |
| `ADMIN-002` | Authenticated In-Session Password Change & Forced First-Login Rotation (`must_change_password`) | Admin | `BLOCKED_BACKEND` | Dev | `POST /api/v1/admin/auth/change-password` + session flag | Dev contract | G | Rotation without DB SQL hacks | Phase 9.6 Report | Await Dev |
| `ADMIN-003` | Per-Staff Active Session Inventory & Granular Revocation | Admin | `BLOCKED_BACKEND` | Dev | `GET/DELETE /api/v1/admin/staff/:id/sessions` | Dev contract | G | Honest UI gap notice until endpoint ships | `SecuritySettingsSection.tsx` | Await Dev |
| `ADMIN-004` | Admin MFA / TOTP Enrollment & Verification UI | Admin | `BLOCKED_BACKEND` | Dev & Sadar | TOTP QR, challenge verify, Supabase MFA storage | Dev + Sadar | Future | Read-only `mfaEnabled` telemetry only | `StaffDetailDrawer.tsx` | Future security phase |
| `ADMIN-005` | Admin Staff Role Reassignment (`enableStaffRoleReassignment = false`) | Admin | `DEFERRED_TO_APPROVED_STAGE` | Dev & Vishal | `PATCH /api/v1/admin/staff/:staffId/role` | v1.1 scope gate | Post-v1.0 | Role dropdown hidden in v1.0 | `v1ScopeAlignment.test.tsx` | v1.1 release |
| `ADMIN-006` | Persistent Browser Store Settings CRUD (`enableBrowserSettingsCrud = false`) | Admin | `DEFERRED_TO_APPROVED_STAGE` | Dev & Sadar | `GET/PUT /api/v1/admin/settings` + schema | v1.1 scope gate | Post-v1.0 | Read-only policy view, zero submit buttons | `SettingsPage.tsx` | v1.1 release |
| `ADMIN-007` | Live Backend Integration Health Telemetry (`Supabase`, `Cashfree`, `Shiprocket`, `Cloudinary`, `Resend`, `Google Maps`) | Admin | `BLOCKED_BACKEND` | Dev | Authenticated `GET /api/v1/admin/system/health` | Dev contract | G | Zero fake green `"Connected"` badges | `IntegrationStatusSection.tsx` | Await Dev |
| `ADMIN-008` | Server-Side Activity Logs Filtering, Pagination & Redacted CSV Export | Admin | `BLOCKED_BACKEND` | Dev | Query params + `GET /api/v1/admin/logs/export` | Dev contract | Post-v1.0 | Client redaction prevents secret leakage | `ActivityLogsPage.tsx` | Await Dev |
| `ADMIN-009` | Deferred v1.1 Commerce Modules (`Customers CRM`, `VIP Loyalty`, `Style Gallery`, `Restock Demand`, `Lookbook CMS`, `Numeric Sizes`) | Admin | `DEFERRED_TO_APPROVED_STAGE` | Dev & Vishal | Backend v1.1 endpoints | v1.1 approval | Post-v1.0 | All `V1_ADMIN_SCOPE` flags remain `false` | `stageBDemoIsolation.test.tsx` | v1.1 release |

---

### 2G. Homepage & Merchandising CMS Requirements (`CMS-001` – `CMS-032`)

> **Owner Clarification (Stage B Finalization):** Authorized administrators must eventually manage Customer homepage content from the VIDEYA Admin Panel **without code edits, GitHub pushes, or frontend redeployments** for routine content updates. Phase 9.6.1 created `HomepageEditorPage.tsx` (`enableHomepageCms = false` in v1.0), **NOT** live CMS publishing. Every CMS capability below is tracked individually; **none** are marked live-published until backend APIs, DB schema, and live E2E verification exist.
>
> **CMS Classification Vocabulary:** `Existing implemented UI` · `QA-only preview` · `Live API integrated` · `Backend-dependent` · `Database-dependent` · `Not yet implemented` · `Live verification pending`

#### Banner and Campaign Management (`CMS-001` – `CMS-006`)

| ID | CMS Requirement | CMS Classification | Status | Owner | Backend / DB Dependency | Remaining Action |
|---|---|---|---|---|---|---|
| `CMS-001` | Add, edit, archive, and reorder hero campaign slides | `Existing implemented UI`, `QA-only preview`, `Backend-dependent`, `Database-dependent` | `BLOCKED_BACKEND` | Vishal, Dev & Sadar | `/api/v1/admin/homepage/campaigns` + DB ordering table | Deferred CMS milestone; keep `enableHomepageCms = false` |
| `CMS-002` | Manage desktop and mobile campaign banner images independently (signed media upload) | Local copy or media checks only · server required | `PARTIALLY_IMPLEMENTED` | Vishal, Dev & Sadar | Cloudinary signed upload + responsive media columns | CustomizationPage.tsx · confirm signed media, revision validation and persistence |
| `CMS-003` | Manage campaign videos and poster images with format/size validation | Local copy or media checks only · server required | `PARTIALLY_IMPLEMENTED` | Vishal, Dev & Sadar | Cloudinary video transformation / poster asset schema | CustomizationPage.tsx · confirm signed media, revision validation and persistence |
| `CMS-004` | Edit slide headline and supporting description text | Local copy or media checks only · server required | `PARTIALLY_IMPLEMENTED` | Vishal & Dev | Campaign content schema + `/api/v1/homepage` payload | CustomizationPage.tsx · confirm signed media, revision validation and persistence |
| `CMS-005` | Edit CTA button labels and validated internal destination routes | Local copy or media checks only · server required | `PARTIALLY_IMPLEMENTED` | Vishal & Dev | Server-side route allowlist validation (prevent open redirects) | CustomizationPage.tsx · confirm signed media, revision validation and persistence |
| `CMS-006` | Campaign activation toggle and IST start/end scheduling | `Backend-dependent`, `Database-dependent`, `Not yet implemented` | `BLOCKED_BACKEND` | Dev & Sadar | Server scheduler / query-time IST activation window | Confirm cron/query evaluation with Dev |

#### Deals and Promotions (`CMS-007` – `CMS-012`)

| ID | CMS Requirement | CMS Classification | Status | Owner | Backend / DB Dependency | Remaining Action |
|---|---|---|---|---|---|---|
| `CMS-007` | Curate selected products and collections for homepage deals pedestal | `Backend-dependent`, `Database-dependent`, `Not yet implemented` | `BLOCKED_BACKEND` | Dev & Vishal | `/api/v1/admin/deals` + join table to `products`/`collections` | Confirm deals curation API with Dev |
| `CMS-008` | Configure valid discounts and promotional offers (percent/flat/caps) | `Existing implemented UI`, `QA-only preview`, `Backend-dependent`, `Database-dependent` | `BLOCKED_BACKEND` | Dev & Vishal | `enableDiscountsCrud = false`; `/api/v1/admin/discounts` | Deferred v1.1 backend module |
| `CMS-009` | Configure seasonal promotion campaigns (e.g., Winter Sale banner metadata) | `Backend-dependent`, `Database-dependent`, `Not yet implemented` | `BLOCKED_BACKEND` | Dev & Vishal | Campaign-to-promotion link (no hardcoded `"30% OFF"`!) | Keep hero discount derived strictly from verified deals |
| `CMS-010` | Manage promotion start and expiry dates in IST with automatic expiration | `Backend-dependent`, `Database-dependent`, `Not yet implemented` | `BLOCKED_BACKEND` | Dev & Sadar | Authoritative server timestamp check | Confirm IST storage format with Sadar |
| `CMS-011` | Enable and disable controls for individual deals and promotions | `Backend-dependent`, `Database-dependent`, `Not yet implemented` | `BLOCKED_BACKEND` | Dev & Vishal | Atomic `PATCH` toggle + audit log | Confirm RBAC role permissions |
| `CMS-012` | Guarantee real backend-authoritative pricing, GST, and coupon eligibility (zero client math) | `Live API integrated` (Checkout quote contract), `Backend-dependent` (deals pricing) | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | Dev | `/api/v1/checkout/quote`, `/deals` | Verify live server pricing in Stage G |

#### Homepage Content Management (`CMS-013` – `CMS-018`)

| ID | CMS Requirement | CMS Classification | Status | Owner | Backend / DB Dependency | Remaining Action |
|---|---|---|---|---|---|---|
| `CMS-013` | Manage Winterwear & Live Drops section headings, copy, and featured slots | `Backend-dependent`, `Database-dependent`, `Not yet implemented` | `BLOCKED_BACKEND` | Vishal & Dev | `/api/v1/homepage` section config JSON/tables | Define schema with Dev & Sadar |
| `CMS-014` | Manage New Drops highlights and release-window presentation metadata | `Live API integrated` (`drops/upcoming` contract), `Backend-dependent` (CMS copy) | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | Dev & Vishal | `/api/v1/admin/drops` + Customer `/drops/upcoming` | Live DB E2E (Stage G) + CMS copy wiring |
| `CMS-015` | Manage Featured Collections linked to homepage category/collection tiles | `Live API integrated` (`admin/collections`), `Backend-dependent` (homepage slot mapping) | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | Dev & Vishal | `/api/v1/admin/collections` + homepage slot relation | Confirm homepage slot mapping with Dev |
| `CMS-016` | Manage optional Announcement Bar / campaign ticker content where supported | `Not yet implemented`, `Backend-dependent`, `Database-dependent` | `DEFERRED_TO_APPROVED_STAGE` | Vishal & Dev | Only if owner explicitly approves restoring ticker bar | Confirm scope with Vishal before enabling |
| `CMS-017` | Manage White 3D Runway Lookbook outfits, editorial cutouts, pins, and featured product associations | `Backend-dependent`, `Database-dependent`, `Not yet implemented` (`enableLookbookCms = false`) | `BLOCKED_BACKEND` | Dev, Sadar & Vishal | `/api/v1/lookbook` + `/api/v1/admin/lookbook` + 3D pin coordinates schema | Do not replace White 3D Runway UX |
| `CMS-018` | Manage other approved homepage editorial content (statement copy, story block, guarantees copy) | `Not yet implemented`, `Backend-dependent`, `Database-dependent` | `BLOCKED_BACKEND` | Vishal & Dev | Structured CMS key-value content table | Define editable field allowlist |

#### Publishing Workflow (`CMS-019` – `CMS-027`)

| ID | CMS Requirement | CMS Classification | Status | Owner | Backend / DB Dependency | Remaining Action |
|---|---|---|---|---|---|---|
| `CMS-019` | Draft editing isolated from live published homepage content | Local copy or media checks only · server required | `PARTIALLY_IMPLEMENTED` | Dev & Sadar | Draft vs published revision tables (`version`, `status`) | CustomizationPage.tsx · confirm signed media, revision validation and persistence |
| `CMS-020` | Responsive preview (mobile, tablet, desktop) of draft homepage before publishing | Copy preview only | `PARTIALLY_IMPLEMENTED` | Vishal & Dev | Signed draft-preview token or embedded preview iframe | [Final review](VIDEYA_FINAL_MASTER_FRONTEND_EXECUTION_REPORT.md) · Copy widths only. Need signed full-page preview. |
| `CMS-021` | Explicit Publish action promoting validated draft to authoritative live payload | `Backend-dependent`, `Database-dependent`, `Not yet implemented` | `BLOCKED_BACKEND` | Dev & Sadar | Transactional `POST /api/v1/admin/homepage/publish` + cache purge | Never mark functional from UI mock alone |
| `CMS-022` | Unpublish or Archive live campaigns/sections safely with rollback support | `Backend-dependent`, `Database-dependent`, `Not yet implemented` | `BLOCKED_BACKEND` | Dev & Sadar | Soft-archive status + previous-revision restore | Confirm rollback retention policy |
| `CMS-023` | Scheduled publishing & automatic expiry across IST time windows | `Backend-dependent`, `Database-dependent`, `Not yet implemented` | `BLOCKED_BACKEND` | Dev & Sadar | Server job or query-time windowing (zero client clock trust) | Confirm scheduler infra |
| `CMS-024` | Pre-publish validation (required alt text, image aspect ratios, valid routes, active SKUs, no duplicate discounts) | Local copy or media checks only · server required | `PARTIALLY_IMPLEMENTED` | Vishal & Dev | Zod/DTO server validation + inline Admin error list | CustomizationPage.tsx · confirm signed media, revision validation and persistence |
| `CMS-025` | Server-enforced RBAC authorization for draft vs publish actions (`OWNER` / `MANAGER` / `CONTENT_STAFF`) | `Backend-dependent`, `Not yet implemented` | `BLOCKED_BACKEND` | Dev | `requireAdminRole(...)` permission matrix | Confirm whether `CONTENT_STAFF` may publish or only draft |
| `CMS-026` | Immutable audit history of who edited, published, archived, or rolled back homepage content | `Backend-dependent`, `Database-dependent`, `Not yet implemented` | `BLOCKED_BACKEND` | Dev & Sadar | `admin_activity_logs` entries + diff snapshot | Confirm audit payload retention |
| `CMS-027` | Safe recovery from failed publishing (atomic DB transaction; never leave live homepage blank/half-published) | `Backend-dependent`, `Database-dependent`, `Not yet implemented` | `BLOCKED_BACKEND` | Dev & Sadar | Atomic transaction + previous snapshot preservation + clear retry UI | Require rollback test before launch |

#### Homepage CMS Architecture Requirements (`CMS-028` – `CMS-032`)

| ID | CMS Requirement | CMS Classification | Status | Owner | Backend / DB Dependency | Remaining Action |
|---|---|---|---|---|---|---|
| `CMS-028` | All homepage CMS changes persisted through verified backend APIs (zero `localStorage` pretending to publish) | `Backend-dependent`, `Database-dependent`, `Not yet implemented` | `BLOCKED_BACKEND` | Dev & Vishal | REST API contract under `/api/v1/admin/homepage*` | Author API contract before Stage C+ CMS build |
| `CMS-029` | Customer homepage consumes authoritative published CMS payload with honest loading/empty/unavailable states | `Live API integrated` (flag-gated `fetchActiveHomepageCampaigns` stub), `Backend-dependent`, `Live verification pending` | `BLOCKED_BACKEND` | Vishal & Dev | `GET /api/v1/homepage` (enable `V1_CUSTOMER_SCOPE.enableHomepageCms` after backend ships) | Keep `enableHomepageCms = false` until API live |
| `CMS-030` | Routine approved content updates take effect without code edits, GitHub pushes, or frontend redeployments | `Backend-dependent`, `Database-dependent`, `Not yet implemented` | `BLOCKED_BACKEND` | Dev & Vishal | Cache TTL / SWR invalidation policy | Confirm CDN / API cache headers |
| `CMS-031` | Preserve mandatory four homepage sections & exact order (`1. HeroBannerBand`, `2. LookbookStudio`, `3. DealsPedestalStrip`, `4. FlipWindowDeck`); NO unrestricted source-code or layout editing | `Existing implemented UI` (locked order enforced in code & tests) | `IMPLEMENTED` | Vishal | Schema disallows arbitrary HTML/JS/CSS or reordering bands 1–4 | Preserve invariant in CMS schema & tests |
| `CMS-032` | Preserve existing RBAC and V1 scope restrictions (`enableHomepageCms = false`, `enableLookbookCms = false`, `enableDiscountsCrud = false`) until explicitly approved | `Existing implemented UI` | `IMPLEMENTED` | Vishal | `V1_ADMIN_SCOPE` / `V1_CUSTOMER_SCOPE` locks | Flip only via approved release PR |

#### Explicit Homepage CMS Dependency Questions for Dev & Sadar

**For Dev (Backend API & Authorization):**
1. What exact route structure and DTOs will power `/api/v1/homepage` (public published payload) and `/api/v1/admin/homepage/*` (draft CRUD, reorder, preview token, publish, archive, rollback)?
2. Which Admin roles (`OWNER`, `MANAGER`, `CONTENT_STAFF`) can save drafts vs directly publish/unpublish/schedule campaigns and deals?
3. Will `GET /api/v1/lookbook` be added to serve published White 3D Runway outfits, hotspot pin coordinates, and live SKU pricing/stock?
4. What server-side validation & redirect allowlist rules apply to CTA destinations, discount overlaps, and missing media?
5. What cache TTL / revalidation mechanism ensures published changes appear immediately on Customer without redeploying Vercel?
6. How are scheduled IST activations/expiries evaluated (query-time `NOW()` comparison vs cron worker)?

**For Sadar (Database, Storage & RLS):**
1. Which Supabase tables and versioning columns (`homepage_revisions`, `campaign_slides`, `lookbook_outfits`, `homepage_deals`, `cms_audit_snapshots`) will store drafts, published state, and rollback history?
2. What RLS policies guarantee public `anon` reads **only** `published` + active-window records while mutations require verified Admin service-role/RPC authorization?
3. What Cloudinary folders, upload signing endpoints, size/codec limits (especially hero videos & poster images), and retention cleanup apply to CMS media?
4. Confirm database transaction/RPC guarantees so a failed publish cannot leave the live homepage empty or partially updated.

---

### 2H. Hosted Preview Corrections (`HOSTED-001` – `HOSTED-002`), Admin Customization Center (`CUSTOM-001` – `CUSTOM-003`) & Gemini AI Studio (`AI-001` – `AI-009`)

#### Hosted Preview Corrections (`HOSTED-001` – `HOSTED-002`)

| ID | Requirement | Scope | Status | Owner | Backend / Config Dependency | Target Stage | Evidence | Remaining Action |
|---|---|---|---|---|---|---|---|---|
| `HOSTED-001` | Resolve stale Admin `Back to Customer Login` link (`erzyfaio6` → current authorized Customer Preview via `VITE_CUSTOMER_APP_URL`; reject non-HTTP(S) URLs) | Admin | `IMPLEMENTED` | Vishal | Update `VITE_CUSTOMER_APP_URL` on `videya-admin` Preview scope (prefer stable alias once approved) | C | `adminAuthService.ts`, `stageCNavigationAndSync.test.tsx` | Preview login link verified. Supply the matching Customer URL per deployment. |
| `HOSTED-002` | Suppress `"SALE NOW LIVE"` and `View All Products (0)` during unavailable/empty catalog states | Customer | `IMPLEMENTED` | Vishal | Live `/api/v1/deals` and `/api/v1/products` | C | `DealsPedestalStrip.tsx`, `ProductListingBand.tsx`, `stageCConnectedFeatures.test.tsx` | Live API check in Stage G |

#### Admin Customization Center (`CUSTOM-001` – `CUSTOM-003`) — *Gated editor and local composition*

> **Owner Clarification:** The Admin Panel must include a separate navigation section named **`Customization`** covering Homepage Editor, Hero & Banners, Deals & Offers, Campaigns, Collections & Drops, Lookbook, Editorial Content, Gemini AI Studio, and Preview & Publishing History. **Reuse** the existing Phase 9.6.1 `HomepageEditorPage.tsx` (`/homepage-editor`) without duplicating editors or enabling unimplemented publishing actions.

| ID | Requirement | Scope | Status | Owner | Dependency | Target Stage | Remaining Action |
|---|---|---|---|---|---|---|---|
| `CUSTOM-001` | Add dedicated **`Customization`** navigation section in Admin sidebar respecting RBAC & `V1_ADMIN_SCOPE` locks | Admin | `IMPLEMENTED` | Vishal | homepage:read and homepage:write | Frontend preparation approved | [Final review](VIDEYA_FINAL_MASTER_FRONTEND_EXECUTION_REPORT.md) · Permission-gated /customization. Verify with live staff. |
| `CUSTOM-002` | Reuse existing `HomepageEditorPage.tsx` (`/homepage-editor`) & CMS draft/publish workflow without duplicating editors | Admin | `PARTIALLY_IMPLEMENTED` | Vishal & Dev | `CMS-001..032` backend APIs & versioning tables | Frontend preparation approved | [Final review](VIDEYA_FINAL_MASTER_FRONTEND_EXECUTION_REPORT.md) · Shared warning and gated editor link. Await persistence. |
| `CUSTOM-003` | Unified customization workspace showing capability availability across Hero & Banners, Deals & Offers, Campaigns, Collections & Drops, Lookbook, Editorial Content, Gemini AI Studio, and Preview & Publishing History | Admin | `PARTIALLY_IMPLEMENTED` | Vishal, Dev & Sadar | `/api/v1/admin/homepage*`, `/api/v1/admin/lookbook*`, `/api/v1/admin/discounts*` | Frontend preparation approved | [Final review](VIDEYA_FINAL_MASTER_FRONTEND_EXECUTION_REPORT.md) · Eight sections and transient copy preview. Connect approved CMS. |

#### Google Gemini AI Studio (`AI-001` – `AI-009`) — *Manual brief available, provider blocked*

> **Safety Rule:** AI must **never** autonomously modify the public storefront, product pricing, inventory, financial data, or authorization rules. All generated content stays strictly **draft** until an authorized human explicitly publishes via verified CMS APIs. Zero secret Gemini keys may ever be bundled in the browser.

| ID | Requirement | Scope | Status | Owner | Dependency | Target Stage | Remaining Action |
|---|---|---|---|---|---|---|---|
| `AI-001` | Audit Google Gemini API compatibility, approved models, regional availability, and pricing/budget limits | Both | `PARTIALLY_IMPLEMENTED` | Dev, Sadar & Vishal | Approved provider account & budget | Frontend preparation approved | [Final review](VIDEYA_FINAL_MASTER_FRONTEND_EXECUTION_REPORT.md) · Public capabilities reviewed. Confirm model, region, spend and project limits. |
| `AI-002` | AI content generation for campaign headlines, descriptions, hero copy, CTA text, product marketing copy, seasonal promotion concepts, brand ideas, and editorial refinement | Admin | `BLOCKED_BACKEND` | Dev & Vishal | Proposed `POST /api/v1/admin/content/generations` · Dev confirmation required | Customization Center & AI Studio | Keep deferred until API contract ships |
| `AI-003` | AI-assisted banner/media concepts, approved image generation/editing, desktop/mobile variants via existing approved upload/storage pipeline (never misrepresenting actual garment photos) | Admin | `BLOCKED_PROVIDER` | Dev, Sadar & Vishal | Approved image-generation capability + Cloudinary pipeline | Customization Center & AI Studio | Enforce honest product photography rule |
| `AI-004` | Prompt input, content-type selector, loading state, error/retry handling, editable generated draft, and manual refinement | Admin | `PARTIALLY_IMPLEMENTED` | Vishal | `AI-002` / `AI-003` endpoints | Frontend preparation approved | [Final review](VIDEYA_FINAL_MASTER_FRONTEND_EXECUTION_REPORT.md) · Brief, manual copy, error and retry UI. Connect approved server adapter. |
| `AI-005` | Responsive desktop/tablet/mobile preview of AI-generated drafts before approval | Admin | `PARTIALLY_IMPLEMENTED` | Vishal | Draft preview route/token (`CMS-020`) | Frontend preparation approved | [Final review](VIDEYA_FINAL_MASTER_FRONTEND_EXECUTION_REPORT.md) · Responsive text rehearsal only. Verify approved generated output. |
| `AI-006` | Mandatory human approval before publishing AI drafts solely through verified CMS publish operation (`CMS-021`) | Both | `DEFERRED_TO_APPROVED_STAGE` | Dev & Vishal | Transactional CMS publish + RBAC | Customization Center & AI Studio | Zero autonomous publishing |
| `AI-007` | Backend-mediated Gemini requests, server-side secret storage, and Admin RBAC permissions (zero browser-bundled keys) | Both | `BLOCKED_BACKEND` | Dev & Sadar | Server env secrets + `requireAdminPermission` | Customization Center & AI Studio | Security invariant |
| `AI-008` | Usage limits, quota management, cost monitoring, and graceful provider error/429/503 states | Both | `PARTIALLY_IMPLEMENTED` | Dev & Sadar | Per-admin/org rate limits & billing alerts | Frontend preparation approved | [Final review](VIDEYA_FINAL_MASTER_FRONTEND_EXECUTION_REPORT.md) · Error presentation only. Enforce limits server-side. |
| `AI-009` | Draft version history, immutable operation audit history, and privacy-safe prompts (no customer PII sent to AI) | Both | `BLOCKED_SCHEMA` | Dev & Sadar | Audit log table & PII redaction rules | Customization Center & AI Studio | Confirm retention policy |

---

### 2I. Admin Login Redesign (`LOGIN-001` – `LOGIN-007`), Role-Specific Workspaces (`ROLE-001` – `ROLE-006`) & Customer Support Center (`SUPPORT-001` – `SUPPORT-018`) — *Added Stage D*

#### Admin Login Redesign (`LOGIN-001` – `LOGIN-007`) — *Stage D*

| ID | Requirement | Scope | Owner | Status | Target Stage | Dependencies | Approval Requirement | Acceptance Criteria | Evidence | Remaining Action |
|---|---|---|---|---|---|---|---|---|---|---|
| `LOGIN-001` | Redesign `AdminLoginPage.tsx` with premium split operations console layout & official VIDEYA feather emblem/wordmark | Admin | Vishal | `IMPLEMENTED` | D | Official PNG brand marks (`videya-mark*.png`, `videya-wordmark*.png`) | Dev request + Vishal review | Zero legacy pink/navy palette; refined Electric Blue `#0A84FF` hierarchy | `AdminLoginPage.tsx`, `apps/admin/docs/stage-d/` | Visual sign-off & hosted Preview check |
| `LOGIN-002` | Full Light and Dark appearance support on `/login` with subtle Sun/Moon toggle synced to `videya_admin_theme` | Admin | Vishal | `IMPLEMENTED` | D | `AdminThemeContext` | Approved (Stage D) | Unauthenticated `/login` defaults Light and switches cleanly to deep graphite Dark | `AdminLoginPage.tsx`, `dark-theme.css` | Hosted Preview check |
| `LOGIN-003` | Clean single-column responsive mobile authentication layout with safe-area spacing & proper virtual-keyboard attributes | Admin | Vishal | `IMPLEMENTED` | D | CSS `env(safe-area-inset-*)` | Approved (Stage D) | No decorative rail obscuring mobile form; `autoComplete`, `autoCapitalize="none"`, 46px inputs | `AdminLoginPage.tsx`, 14-viewport CDP | Physical device check (Stage F) |
| `LOGIN-004` | Preserve existing Admin authentication, validation, password visibility toggle, loading/error states, recovery flow & RBAC redirect contracts | Admin | Vishal & Dev | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | D | `POST /api/v1/admin/auth/login`, `/recover`, `/reset-password` | Security invariant | Zero auth bypass; preserves exact error handling and session redirect | `AdminLoginPage.tsx`, Stage D unit tests | Live backend auth E2E (Stage G) |
| `LOGIN-005` | Zero public Admin registration, zero demo login buttons, zero fake credentials, zero Customer-side Admin gateway | Both | Vishal | `IMPLEMENTED` | D | Separate Admin portal architecture | Security invariant | QA fixture entry strictly gated behind non-prod `VITE_ADMIN_USE_FIXTURES=true` | `AdminLoginPage.tsx`, `stageBDemoIsolation.test.tsx` | None |
| `LOGIN-006` | Preserve validated HTTP(S) `Back to Customer Login` return link using `getCustomerLoginUrl()` (`VITE_CUSTOMER_APP_URL`) | Admin | Vishal | `IMPLEMENTED` | D | Preview env `VITE_CUSTOMER_APP_URL` | Approved (`HOSTED-001`) | Rejects `javascript:` / non-HTTP(S) values; points to active Customer Preview | `adminAuthService.ts`, `AdminLoginPage.tsx` | Update Preview env on deploy |
| `LOGIN-007` | Accessible input labels, password toggle `aria-label`, `role="alert"` errors, `role="status"` notices & visible `#0A84FF` focus rings | Admin | Vishal | `IMPLEMENTED` | D | None | Accessibility standard | Keyboard operable tab order & AA+ contrast in Light/Dark | `AdminLoginPage.tsx`, Stage D tests | Screen-reader verification (Stage F) |

#### Role-Specific Admin Workspaces (`ROLE-001` – `ROLE-006`) — *"Jaisa Naam, Waisa Kaam" (One Shared Admin App)*

| ID | Requirement | Scope | Owner | Status | Target Stage | Dependencies | Approval Requirement | Acceptance Criteria | Evidence | Remaining Action |
|---|---|---|---|---|---|---|---|---|---|---|
| `ROLE-001` | `OWNER` workspace: full authorized overview (revenue, profit, GST, inventory, orders, returns, customers, staff, settings) | Admin | Vishal & Dev | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | R / G | Backend RBAC (`36` perms) | Active v1.0 | Role-specific landing at / with existing permissions | [Stage R](../STAGE_R_ROLE_SPECIFIC_WORKSPACES_REPORT.md) | Validate live scope and workflow with Dev |
| `ROLE-002` | `MANAGER` workspace: operational overview (orders, inventory, returns, fulfillment, permitted analytics; zero owner-only controls) | Admin | Vishal & Dev | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | R / G | Backend RBAC (`28` perms) | Active v1.0 | Role-specific landing at / with existing permissions | [Stage R](../STAGE_R_ROLE_SPECIFIC_WORKSPACES_REPORT.md) | Validate live scope and workflow with Dev |
| `ROLE-003` | `ORDER_STAFF` workspace: tailored order processing queue, packing, shipping/fulfillment & authorized returns tasks | Admin | Vishal & Dev | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | R / G | Live landing verification and Dev decision on `finance:read` scope | `AWAITING_DEV_CHAT_REPLY` | Role-specific landing at / with existing permissions | [Stage R](../STAGE_R_ROLE_SPECIFIC_WORKSPACES_REPORT.md) | Dev to confirm finance:read and staging redaction |
| `ROLE-004` | `CONTENT_STAFF` workspace: tailored product content, media, collections, drops, campaign workflows & gated Customization Center | Admin | Vishal & Dev | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | R / G | Dev reply on landing route + `CMS-025` publish rights | `AWAITING_DEV_CHAT_REPLY` | Role-specific landing at / with existing permissions | [Stage R](../STAGE_R_ROLE_SPECIFIC_WORKSPACES_REPORT.md) | Validate live scope and workflow with Dev |
| `ROLE-005` | `INVENTORY_STAFF` workspace: tailored stock availability, variants/SKU management, low-stock queue, adjustments & movement logs | Admin | Vishal & Dev | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | R / G | Live landing verification and Dev decision on `finance:read` scope | `AWAITING_DEV_CHAT_REPLY` | Role-specific landing at / with existing permissions | [Stage R](../STAGE_R_ROLE_SPECIFIC_WORKSPACES_REPORT.md) | Dev to confirm finance:read and staging redaction |
| `ROLE-006` | `CUSTOMER_SUPPORT` future role workspace: support queue, conversations, tickets, callback management, AI assist & authorized order context (zero financials/staff/owner settings) | Admin | Dev, Sadar & Vishal | `BLOCKED_BACKEND` | CS | Backend `CUSTOMER_SUPPORT` RBAC enum + DB schema | `AWAITING_DEV_CHAT_REPLY` / `AWAITING_SADAR_CHAT_REPLY` | One shared Admin app; never grant via frontend-only logic | `VIDEYA_ROLE_SPECIFIC_ADMIN_UI_AUDIT.md` | Await Dev/Sadar role & permission contract |

#### Customer Support Center — Authenticated order help and pending services (`SUPPORT-001` – `SUPPORT-018`)

> **Isolation Note:** Automated outbound order-confirmation AI calls remain **DEFERRED**. **Admin Sales AI Assistant** remains **ON HOLD** until hosting & explicit owner approval. **Customer Support AI** and **Admin Gemini Content-Generation AI (`AI-001..009`)** are strictly separate capabilities, permissions, and cost budgets. Zero live Support AI or callback code is implemented in Stage D.

| ID | Requirement | Scope | Owner | Status | Target Stage | Dependencies | Approval Requirement | Acceptance Criteria | Evidence | Remaining Action |
|---|---|---|---|---|---|---|---|---|---|---|
| `SUPPORT-001` | Customer Support entry points across Help & Support, Customer Account, My Orders, Order Detail, Order Tracking & `Get Help With This Order` | Customer | Vishal | `IMPLEMENTED` | Support frontend | Support routes & API contract | Explicit milestone approval | Consistent contextual entry links passing order ID safely | SupportCenter.tsx | [Final review](VIDEYA_FINAL_MASTER_FRONTEND_EXECUTION_REPORT.md) · Protected Help & Support links. Recheck authenticated sessions. |
| `SUPPORT-002` | AI-first Customer Support conversation UI with category selector (`Order Related`, `Returns & Refunds`, `Product Query`, `Payment & COD`, `Other Issues`, delivery/tracking) | Customer | Vishal & Dev | `PARTIALLY_IMPLEMENTED` | Support frontend | Server-mediated Support AI API | `AWAITING_DEV_CHAT_REPLY` | Clear category routing & accessible conversation thread | SupportCenter.tsx | [Final review](VIDEYA_FINAL_MASTER_FRONTEND_EXECUTION_REPORT.md) · Six topics and policy links. Await authorized conversation API. |
| `SUPPORT-003` | Authenticated Order-Context picker displaying real product thumbnail, order ID, order/payment/shipment status & verified delivery ETA only if available | Customer | Vishal & Dev | `PARTIALLY_IMPLEMENTED` | Support frontend | Authorized order-context API + Shiprocket status | `AWAITING_DEV_CHAT_REPLY` | Deep-link from Order Detail into same thread; safe context switch; never re-ask for order ID | SupportCenter.tsx | [Final review](VIDEYA_FINAL_MASTER_FRONTEND_EXECUTION_REPORT.md) · Account-scoped picker. Verify shipment data and server ownership. |
| `SUPPORT-004` | Server-side customer-order ownership verification on every support lookup & conversation attachment | Both | Dev & Sadar | `BLOCKED_SCHEMA` | CS | RLS + server ownership middleware | `AWAITING_SADAR_CHAT_REPLY` | Cross-customer order access always rejected (`403`/`404`) | Documented Stage D | Confirm RLS rules with Sadar |
| `SUPPORT-005` | Strict AI safety rules: grounded strictly in approved VIDEYA policies & verified backend facts (never fabricate tracking, ETA, payment, refund, or policy) | Both | Dev & Vishal | `BLOCKED_BACKEND` | CS | Approved knowledge base + backend guardrails | `AWAITING_DEV_CHAT_REPLY` | Zero hallucinated promises; zero exposed AI API keys in client | Documented Stage D | Co-author policy grounding rules |
| `SUPPORT-006` | Zero silent sensitive AI mutations (AI may NOT execute refunds, cancellations, address edits, or payments without explicit human/API flow) | Both | Dev & Vishal | `BLOCKED_BACKEND` | CS | Tool permission allowlist | Security invariant | Explicit confirmation or staff escalation required | Documented Stage D | Enforce in backend AI orchestrator |
| `SUPPORT-007` | Human support escalation flow from AI thread preserving full conversation & verified order context | Both | Dev & Vishal | `BLOCKED_BACKEND` | CS | Ticket creation API | `AWAITING_DEV_CHAT_REPLY` | Seamless handoff with zero repeat questioning | Documented Stage D | Define escalation DTO with Dev |
| `SUPPORT-008` | Explicit Human Callback request with customer consent, verified contact confirmation, queue creation, queue status & history | Both | Dev, Sadar & Vishal | `BLOCKED_BACKEND` | CS | Callback schema + telephony provider decision | `AWAITING_DEV_CHAT_REPLY` / `AWAITING_SADAR_CHAT_REPLY` | Displays real estimated wait & queue position ONLY if backend provides them; clear VIDEYA callback notice | Documented Stage D | Confirm queue/provider plan |
| `SUPPORT-009` | Callback cancel / reschedule actions (where supported), resolved status & post-resolution CSAT feedback | Both | Dev & Vishal | `BLOCKED_BACKEND` | CS | Callback mutation APIs + CSAT table | `AWAITING_DEV_CHAT_REPLY` | Honest unavailable state if reschedule unsupported | Documented Stage D | Define lifecycle states with Dev |
| `SUPPORT-010` | Admin `CUSTOMER_SUPPORT` Callback Queue, All Tickets & Unified Conversations views | Admin | Vishal & Dev | `PARTIALLY_IMPLEMENTED` | CS | `ROLE-006` + ticket/callback APIs | `AWAITING_DEV_CHAT_REPLY` | Filterable operational queues with SLA/status indicators | SupportDesk.tsx isolated queue filters and detail view only | Obtain scoped case projections and verified support access |
| `SUPPORT-011` | Admin Knowledge Base management & approved policy snippet search inside Support workspace | Admin | Vishal & Dev | `BLOCKED_BACKEND` | CS | KB schema & versioning API | `AWAITING_SADAR_CHAT_REPLY` | Grounding source shared safely with Support AI | Documented Stage D | Confirm KB storage with Sadar |
| `SUPPORT-012` | Admin AI Assist generating issue summaries & draft replies (human-reviewed before send; separate from Gemini content AI) | Admin | Vishal & Dev | `BLOCKED_BACKEND` | CS | Server-mediated Support AI endpoint | `AWAITING_DEV_CHAT_REPLY` | Human approves before customer sees reply | Documented Stage D | Separate budget & RBAC from `AI-001..009` |
| `SUPPORT-013` | Authorized customer/order context panel inside Admin Support ticket showing related queries, reviews, complaints & returns | Admin | Vishal & Dev | `BLOCKED_BACKEND` | CS | Scoped read-only customer/order context DTO | `AWAITING_DEV_CHAT_REPLY` | Least-privilege fields; zero unrestricted financial dumps | Documented Stage D | Confirm DTO fields with Dev |
| `SUPPORT-014` | Ticket assignment, reassignment (where permitted), internal support notes, ticket status transitions & resolution history | Admin | Vishal, Dev & Sadar | `BLOCKED_SCHEMA` | CS | Ticket events + assignment audit tables | `AWAITING_SADAR_CHAT_REPLY` | Immutable auditable timeline of notes & transitions | Documented Stage D | Confirm schema with Sadar |
| `SUPPORT-015` | `Call Customer` action strictly tied to verified telephony capability & auditable call log | Admin | Dev & Vishal | `BLOCKED_PROVIDER` | CS | Approved telephony/click-to-call provider | `AWAITING_DEV_CHAT_REPLY` | Never fake completed calls without provider confirmation | Documented Stage D | Decide provider or manual dial-link |
| `SUPPORT-016` | Support operational metrics & CSAT feedback summary scoped to Support managers / OWNER | Admin | Vishal & Dev | `BLOCKED_BACKEND` | CS | Support metrics aggregation API | `AWAITING_DEV_CHAT_REPLY` | No fabricated charts or placeholder percentages | Documented Stage D | Define KPI definitions |
| `SUPPORT-017` | Support workspace security invariants: zero unrestricted financial data, zero credentials/secrets, zero staff management or owner settings, backend RBAC + audit logs | Both | Dev, Sadar & Vishal | `BLOCKED_BACKEND` | CS | Backend middleware + RLS + audit log schema | Security invariant | Verified 403 on unauthorized Admin routes | Documented Stage D | Verify in Support milestone |
| `SUPPORT-018` | Explicit deferral markers: **automated order-confirmation AI calls DEFERRED**; **Admin Sales AI Assistant ON HOLD** pending hosting & explicit owner approval | Both | Vishal & Dev | `DEFERRED_TO_APPROVED_STAGE` | Hold / Post-Hosting | Explicit owner approval | Hold locked | Never merged into Support AI or Gemini Content AI scope | Documented Stage D | Keep frozen until approved |

---

## 3. Demo Removal Tracker Summary (Linked to Full 42-Row File-Level Registry)
Full table with exact paths, routes, classifications, replacements, data sources, owners, backend dependencies, verification evidence, statuses, and remaining gaps lives in:
**[`apps/customer/docs/VIDEYA_DEMO_REMOVAL_REAL_IMPLEMENTATION_TRACKER.md`](../../customer/docs/VIDEYA_DEMO_REMOVAL_REAL_IMPLEMENTATION_TRACKER.md)** (`DR-001` through `DR-042`).

Summary counts *(corrected — `42` total unique entries)*:
- **Public Demo Entries / Customer-to-Admin Gateways Removed or Strictly Isolated:** `DR-001`, `DR-002`, `DR-003`, `DR-004`, `DR-007`, `DR-022` (`6` findings).
- **Live-Path Fixture Fallbacks Eliminated / Hardened:** `DR-005`, `DR-006`, `DR-008`, `DR-009`, `DR-010`, `DR-021`, `DR-023`, `DR-024`, `DR-028`, `DR-029`, `DR-030`, `DR-031`, `DR-032`, `DR-033`, `DR-034`, `DR-035`, `DR-036`, `DR-038`, `DR-042` (`19` findings).
- **Retained Isolated QA / Test Fixtures:** `DR-015`, `DR-016`, `DR-017`, `DR-025`, `DR-027`, `DR-037`, `DR-041` (`7` findings).
- **Unverified Media / Brand / Placeholder / Provider / Deferred Items Documented:** `DR-011`, `DR-012`, `DR-013`, `DR-014`, `DR-018`, `DR-019`, `DR-020`, `DR-026`, `DR-039`, `DR-040` (`10` findings).

*(Verification: `6 + 19 + 7 + 10 = 42` unique entries `DR-001`–`DR-042`.)*

---

## 4. Final Completeness Cross-Reference Gate (Original `30` + Stage B `18` + CMS `5` + Stage C `6` + Stage D `5` = `64` Verified Entries)

| Required Backlog Item | Mapped ID(s) | Status | Target Stage | Owner |
|---|---|---|---|---|
| 1. Both-app demo removal | `DEMO-001`, `DEMO-002`, `DEMO-003` | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | B | Vishal |
| 2. Complete demo-removal tracker | `DEMO-005` (`DR-001..DR-042`) | `IMPLEMENTED` | B / C | Vishal |
| 3. Production fixture isolation | `DEMO-004`, `DR-005`, `DR-021` | `IMPLEMENTED` | B | Vishal |
| 4. Existing right Member Access drawer | `AUTH-001`, `AUTH-004` | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | B | Vishal |
| 5. Guest Sign In | `AUTH-001` | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | B | Vishal |
| 6. Create Account | `AUTH-001`, `AUTH-002` | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | B | Vishal |
| 7. Forgot Password placement | `AUTH-003` | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | B | Vishal & Dev |
| 8. All Customer-facing Admin gateway removals | `AUTH-002`, `DR-002..004` | `IMPLEMENTED` | B | Vishal |
| 9. Demo account preview removal | `DEMO-002`, `DR-002`, `DR-007`, `DR-022` | `IMPLEMENTED` | B | Vishal |
| 10. Real customer account design | `ACCOUNT-001` | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | B | Vishal |
| 11. Left collapsible navigation | `ACCOUNT-002` | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | B | Vishal |
| 12. Mobile account drawer | `ACCOUNT-002` | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | B | Vishal |
| 13. Red Logout | `AUTH-004`, `ACCOUNT-002`, `ACCOUNT-005` | `IMPLEMENTED` | B | Vishal |
| 14. Actual identity and verification | `ACCOUNT-001`, `ACCOUNT-003` | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | B | Vishal & Dev |
| 15. Google Maps address selection | `MAPS-001`, `MAPS-002` | `BLOCKED_PROVIDER` | C | Vishal, Sadar & Dev |
| 16. Address persistence & checkout reuse | `MAPS-003` | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | C / G | Vishal & Dev |
| 17. Customer/Admin review sync | `REVIEWS-001`, `REVIEWS-003` | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | C | Dev & Vishal |
| 18. Cloudinary review media | `REVIEWS-002` | `BLOCKED_PROVIDER` | C | Sadar & Dev |
| 19. Actual returns/refund timeline | `RETURNS-001`, `RETURNS-002` | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | C | Vishal & Dev |
| 20. VIP membership header | `VIP-001` | `BLOCKED_BACKEND` | C | Dev & Vishal |
| 21. Authoritative membership rules | `VIP-002`, `VIP-003`, `VIP-004` | `AWAITING_DEV_CHAT_REPLY` | C | Dev |
| 22. Payment-confirmed animation | `PAYMENT-001`, `PAYMENT-004`, `PAYMENT-005` | `AWAITING_DEV_CHAT_REPLY` | E | Vishal & Dev |
| 23. Invoice-generation animation | `PAYMENT-002` | `AWAITING_DEV_CHAT_REPLY` | E | Vishal & Dev |
| 24. Dev's animation reference request | `PAYMENT-003` | `AWAITING_DEV_CHAT_REPLY` | Stage E on hold | Dev |
| 25. Customer settings-only Theme control | `THEME-002` | `IMPLEMENTED` | D | Vishal |
| 26. Admin top-header Theme toggle | `THEME-003` | `IMPLEMENTED` | D | Vishal |
| 27. Default Light theme | `THEME-001` | `IMPLEMENTED` | D | Vishal |
| 28. System appearance | `THEME-001`, `THEME-004`, `THEME-005` | `IMPLEMENTED` | D | Vishal |
| 29. Independent Liquid Glass | `GLASS-001` | `IMPLEMENTED` *(Customer)* / `AWAITING_OWNER_APPROVAL` *(Admin)* | D | Vishal |
| 30. Liquid Glass in Light and Dark | `GLASS-001`, `GLASS-004` | `IMPLEMENTED` | D | Vishal |
| 31. Default Liquid Glass OFF | `GLASS-001` | `IMPLEMENTED` | D | Vishal |
| 32. Reference repository compatibility prototype | `GLASS-003` | `IMPLEMENTED` | D | Vishal |
| 33. Selective premium glass interactions | `GLASS-002`, `GLASS-004`, `GLASS-005` | `PARTIALLY_IMPLEMENTED` | D | Vishal |
| 34. Low-performance & accessibility fallbacks | `GLASS-006` | `PARTIALLY_IMPLEMENTED` | D | Vishal |
| 35. Existing AFTER DARK brand design | `THEME-006`, Phase 8.3 baseline | `IMPLEMENTED` | Preserved | Vishal |
| 36. White 3D runway preservation | `THEME-006`, `MERCH-006` | `IMPLEMENTED` | Preserved | Vishal |
| 37. Mandatory homepage section order (`1–4`) | `MERCH-006` (`HeroBannerBand` → `LookbookStudio` → `DealsPedestalStrip` → `FlipWindowDeck`) | `IMPLEMENTED` | Preserved | Vishal |
| 38. Android & iPhone optimization | `RESP-001` | `PARTIALLY_IMPLEMENTED` | F (Phase 9.7) | Vishal |
| 39. Tablet optimization | `RESP-001`, `RESP-002` | `PARTIALLY_IMPLEMENTED` | F (Phase 9.7) | Vishal |
| 40. Laptop & desktop optimization | `RESP-001`, `RESP-002` | `PARTIALLY_IMPLEMENTED` | F (Phase 9.7) | Vishal |
| 41. Ultrawide & television optimization | `RESP-001`, `RESP-002` | `PARTIALLY_IMPLEMENTED` | F (Phase 9.7) | Vishal |
| 42. 4K optimization | `RESP-001`, `RESP-002` | `PARTIALLY_IMPLEMENTED` | F (Phase 9.7) | Vishal |
| 43. All animation compatibility requirements | `GLASS-003`, `GLASS-006`, `PAYMENT-001` | `PARTIALLY_IMPLEMENTED`  · Stage E on hold | D / E / F | Vishal |
| 44. Physical-device vs emulated QA distinction | `RESP-003` | `IMPLEMENTED` | Ongoing | Vishal |
| 45. Existing Admin V1 scope | `ADMIN-001..009`, `VIP-004`, `MERCH-005..006` | `IMPLEMENTED` | Ongoing | Vishal |
| 46. Dev & Sadar chat-reply workflow | `PAYMENT-003`, Stage B Report §§31–32 | `AWAITING_DEV_CHAT_REPLY` / `AWAITING_SADAR_CHAT_REPLY` | Ongoing | Dev & Sadar |
| 47. No unauthorized integration merge | Roadmap Notice (`testing` / `main` locked) | `IMPLEMENTED` | Locked | Vishal |
| 48. Preview-only publishing vs Production locked | Roadmap Notice (Vercel Preview allowed; `--prod` locked) | `IMPLEMENTED` | Locked | Vishal |
| 49. Homepage CMS Banner & Campaign Management | `CMS-001..006` | `PARTIALLY_IMPLEMENTED`  / `BLOCKED_BACKEND` | CM | Vishal, Dev & Sadar |
| 50. Homepage CMS Deals & Promotions | `CMS-007..012` | `BLOCKED_BACKEND` | CM | Vishal, Dev & Sadar |
| 51. Homepage CMS Content Management | `CMS-013..018` | `BLOCKED_BACKEND` | CM | Vishal, Dev & Sadar |
| 52. Homepage CMS Publishing Workflow | `CMS-019..027` | `PARTIALLY_IMPLEMENTED`  / `BLOCKED_BACKEND` | CM | Vishal, Dev & Sadar |
| 53. Homepage CMS Architecture (no-redeploy, locked order 1–4, RBAC) | `CMS-028..032` | `PARTIALLY_IMPLEMENTED` | CM | Vishal, Dev & Sadar |
| 54. Hosted Preview stale Admin→Customer URL & live-offer messaging fixes | `HOSTED-001`, `HOSTED-002` | `IMPLEMENTED` | C | Vishal |
| 55. Connected Saved Addresses, Maps safety helper & `/default` route | `MAPS-001..003` | `BLOCKED_PROVIDER` / `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | C | Vishal, Dev & Sadar |
| 56. Customer/Admin Review `officialResponse`, filters & ID sync contract | `REVIEWS-001..003` | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | C | Vishal & Dev |
| 57. Returns search/13-state filter, empty timeline & refund distinction | `RETURNS-001..002` | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | C | Vishal & Dev |
| 58. Separate Admin **`Customization`** Center reusing `/homepage-editor` | `CUSTOM-001..003` | `PARTIALLY_IMPLEMENTED`  / `BLOCKED_BACKEND` | [Closure](VIDEYA_FRONTEND_CLOSURE_REPORT.md) | Vishal, Dev & Sadar |
| 59. Google Gemini AI Studio (draft-only, backend-mediated, human approval) | `AI-001..009` | `PARTIALLY_IMPLEMENTED`  / `BLOCKED_BACKEND` | [Closure](VIDEYA_FRONTEND_CLOSURE_REPORT.md) | Vishal, Dev & Sadar |
| 60. Premium Admin Login redesign (Light/Dark, mobile, auth/RBAC preserved, no demo/reg) | `LOGIN-001..007` | `IMPLEMENTED` / `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` | D | Vishal |
| 61. Five role dashboards delivered. Support role remains gated. | `ROLE-001..006` | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` / `BLOCKED_BACKEND` | R / G | Vishal, Dev & Sadar |
| 62. Customer Support Center (AI-first, order context, AI safety, human callback queue/CSAT, Admin workspace) | `SUPPORT-001..018` | `PARTIALLY_IMPLEMENTED`  / `BLOCKED_BACKEND` | [Closure](VIDEYA_FRONTEND_CLOSURE_REPORT.md) | Vishal, Dev & Sadar |
| 63. Automated AI order-confirmation calls & Admin Sales AI hold | `SUPPORT-018` | `DEFERRED_TO_APPROVED_STAGE` | Hold / Post-Hosting | Vishal & Dev |
| 64. Admin Liquid Glass owner-approval gate (NO glass switch in Admin yet) | `GLASS-001` | `AWAITING_OWNER_APPROVAL` | D+ | Vishal |

## Closure evidence

[Interaction checks and remaining verification](VIDEYA_FRONTEND_CLOSURE_REPORT.md) supersede historical verification statements. [Contract handoff](VIDEYA_FRONTEND_CONTRACT_HANDOFF.md) lists proposals for review. Older route names in blocked rows are working assumptions only.

## Final execution scope

The [execution report](VIDEYA_FINAL_MASTER_FRONTEND_EXECUTION_REPORT.md) and [D.2 matrix](../../customer/STAGE_D_2_LIQUID_GLASS_FINAL_REPORT.md) supersede earlier milestone summaries for current evidence. Historical Stage D surfaces did not establish touch coverage or upstream rendering parity. All existing owner, schema and provider gates still apply. No live sign-off follows from a fixture pass.
