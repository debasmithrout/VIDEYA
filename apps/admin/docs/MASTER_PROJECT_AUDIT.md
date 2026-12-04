# VIDEYA — MASTER PROJECT AUDIT (PHASE 0)

**Generated:** 2026-12-04 (IST)  
**Repository:** `C:\Users\visha\VIDEYA`  
**Active Git Branch:** `feature/fe-stylish-3d-winterwear` (`3430133`, synced with `origin/feature/fe-stylish-3d-winterwear`)  
**Baseline Working Tree:** Clean (`nothing to commit, working tree clean`)  
**Baseline TypeScript Status:** `apps/customer` (`tsc --noEmit` -> Exit 0), `apps/admin` (`tsc --noEmit` -> Exit 0)  
**Live Dev Servers (Current Environment):**
- Customer Storefront (`apps/customer`): `http://localhost:5173/` (HTTP 200)
- Admin Panel (`apps/admin`): `http://localhost:5174/` (HTTP 200)

---

## 1. Repository & Stack Inventory

| Area | Stack / Tech Observed | Current State | Ownership (`docs/TEAM_RESPONSIBILITIES.md`) |
|---|---|---|---|
| `apps/customer/` | React 18.3, Vite 6.0, TypeScript 5.6, Tailwind CSS 3.4, React Router 6.28, Three.js 0.187, Lucide Icons, `@rollup/wasm-node` | Active storefront UI + 3D Lookbook/Garment viewer + Cart/Wishlist localStorage + Fixture catalog fallback | **Vishal (Authorized)** |
| `apps/admin/` | React 18.3, Vite 6.0, TypeScript 5.6, Tailwind CSS 3.4, React Router 6.28, Lucide Icons, `@rollup/wasm-node` | 15 admin modules built across Milestones 1–6, simulated RBAC switcher, isolated Dev Fixture store (`localStorage`) | **Vishal (Authorized)** |
| `backend/` | Node.js workspace directories (`src/config`, `middleware`, `modules`, `routes`, `services`, `utils`, `tests`) | **Skeleton only** (`.gitkeep` placeholders; 0 endpoints implemented) | **Dev (Read-Only / Handoff Only)** |
| `services/python/` | Python service directories (`python/app`, `python/tests`) | **Skeleton only** (`.gitkeep` placeholders; 0 services implemented) | **Dev (Read-Only / Handoff Only)** |
| `supabase/` | `migrations/`, `schemas/`, `seed/` | **Skeleton only** (`.gitkeep` placeholders; 0 SQL tables/RLS policies implemented) | **Sadar (Read-Only / Handoff Only)** |
| `integrations/` | `cashfree/`, `cloudinary/`, `notifications/`, `shiprocket/` | **Skeleton only** (`.gitkeep` placeholders; no Google Maps, SMTP, or telephony modules yet) | **Sadar (Read-Only / Handoff Only)** |
| `docs/` & Root | Project master docs (`API_CONTRACTS.md`, `DATABASE_SCHEMA.md`, `ARCHITECTURE.md`, `SECURITY.md`, etc.) | High-level skeletal outlines | **Shared (Approval Required Before Edit)** |

---

## 2. Existing vs. Missing Feature Inventory

### 2.1 Customer Frontend (`apps/customer/`)

| Domain | Current Implementation | Status | Missing / Required Work |
|---|---|---|---|
| **Navigation & Branding** | Top promo strip + [Navbar.tsx](file:///c:/Users/visha/VIDEYA/apps/customer/src/components/layout/Navbar.tsx) + [Footer.tsx](file:///c:/Users/visha/VIDEYA/apps/customer/src/components/layout/Footer.tsx) + [VideyaLogo.tsx](file:///c:/Users/visha/VIDEYA/apps/customer/src/components/common/VideyaLogo.tsx) | Implemented | Add links to Account/Profile, Orders, Login, Learning Center, Support, VIP Pass, Homepage FAQ |
| **Storefront Landing & Discovery** | [HomePage.tsx](file:///c:/Users/visha/VIDEYA/apps/customer/src/pages/HomePage.tsx) (Hero, 3D Lookbook Studio, 3D Deals Pedestal, Flip Window Deck, Category Grid, Size Matrix, Product Listing, Value Strip), [CollectionPage.tsx](file:///c:/Users/visha/VIDEYA/apps/customer/src/pages/CollectionPage.tsx), [ProductDetailPage.tsx](file:///c:/Users/visha/VIDEYA/apps/customer/src/pages/ProductDetailPage.tsx), [LookbookPage.tsx](file:///c:/Users/visha/VIDEYA/apps/customer/src/pages/LookbookPage.tsx) | Implemented (Catalog UI + 3D viewers; fixture fallback) | Dynamic Homepage Schema consumer, Homepage Searchable FAQ section, Product Reviews section on PDP |
| **Cart & Wishlist** | [StorefrontContext.tsx](file:///c:/Users/visha/VIDEYA/apps/customer/src/context/StorefrontContext.tsx) + [StorefrontDrawers.tsx](file:///c:/Users/visha/VIDEYA/apps/customer/src/components/layout/StorefrontDrawers.tsx) (`localStorage` persistence) | Partial | Cart "Proceed to Checkout" links back to `/collections/all` — **no Checkout page exists** |
| **Auth Gateway (Customer + Admin Entry)** | Stub text only in `StorefrontDrawers.tsx` (`activeDrawer === 'account'`) | **Missing** | Full `/login` & `/register` UI: email/mobile + password, show/hide, live password strength meter & 5 checks, forgot password, separate Customer vs Admin login gateway (no public Admin signup, no hardcoded admin credentials) |
| **Customer Profile & Saved Addresses** | None | **Missing** | `/account` hub: Profile overview/edit, Saved Addresses (`Google Maps / Places Autocomplete` + geolocation opt-in + map picker + manual entry), Orders link, Wishlist, Returns, Refunds, Invoices, VIP Pass, Support, Logout |
| **Checkout & Flipkart-Style GST Billing** | None | **Missing** | `/checkout`: Address selector/editor, Coupon/VIP code validation, server-driven expandable bill breakdown (SKU, HSN, unit price, discount, delivery fee, packaging fee, other fees, taxable value, CGST/SGST/IGST, total payable; no client-invented tax when backend unavailable), Cashfree checkout handoff |
| **Orders, Tracking, Delivery PIN/OTP** | None | **Missing** | `/account/orders` & `/account/orders/:orderId`: 7-stage event timeline (strictly backend event-driven), state-gated actions, Delivery Verification PIN/OTP instructions & verification status display |
| **Invoices & Email Status** | None | **Missing** | Customer Invoice viewer/download (`GET /invoices/:id`), Invoice history, email status badge |
| **Product Reviews & Ratings** | None | **Missing** | PDP Rating summary + Verified Purchase review list + gated Review submission modal/drawer (stars, text, photos, fabric/fit/quality feedback; backend eligibility check) |
| **Returns, Replacements & Refunds** | Static policy page only ([PoliciesPage.tsx](file:///c:/Users/visha/VIDEYA/apps/customer/src/pages/PoliciesPage.tsx)) | **Missing** | `/account/returns`: Eligible order/item selector, size/qty/reason, auto-linked invoice, **video evidence uploader** (format/size checks, progress, preview, error retry, signed upload handoff), return/replacement/refund status tracker |
| **Support, Chatbot, Queue & Callback** | None | **Missing** | `/support` + floating/accessible Support Launcher: Searchable FAQs, VIDEYA informational Chatbot (non-privileged; escalates to ticket), Ticket creation, Queue position & priority UI, Chat history, Callback request UI |
| **FAQ & Learning Center** | None | **Missing** | Homepage categorized searchable FAQ + `/help-center` (11 visual step-by-step interactive tutorials) |
| **VIDEYA VIP PASS** | None | **Missing** | `/account/vip`: Tier badge (`Regular`, `Loyal`, `Elite`, `VIP` — configurable backend rules), qualifying order counter, progress bar, benefits, inactivity/expiry countdown warnings, membership history |

### 2.2 Admin Panel (`apps/admin/`)

| Module / Capability | Current Implementation | Status | Missing / Required Additions |
|---|---|---|---|
| **Admin Auth & RBAC** | [AdminAuthContext.tsx](file:///c:/Users/visha/VIDEYA/apps/admin/src/context/AdminAuthContext.tsx) + [AdminLayout.tsx](file:///c:/Users/visha/VIDEYA/apps/admin/src/components/layout/AdminLayout.tsx) (15 routes, `OWNER`/`MANAGER`/`INVENTORY_STAFF`/`ORDER_STAFF`/`CONTENT_STAFF` dev simulator) | Partial (No Login Gate) | Dedicated Admin Login screen (`/login`, owner-provisioned credentials via backend JWT, forgot password UI, session timeout/lockout handling, unauthenticated redirect) + expand `AdminPermission` (`reviews:*`, `support:*`, `vip:*`, `invoices:*`, `faqs:*`, `gst_ledger:read`) |
| **Dashboard (`/`), Orders (`/orders`), Products (`/products`), Inventory (`/inventory`)** | Built (Milestones 1–2) | Implemented (Fixture-backed) | Extend Orders drawer with Flipkart-style GST bill breakdown, linked Invoice, Delivery OTP verification status/timestamps, delivery address map preview & PIN search |
| **Pre-Orders, Collections & Drops, Homepage Editor, Discounts, Shipping** | Built (Milestones 3–4) | Implemented (Fixture-backed) | Wire Homepage Editor FAQ block management; extend Discounts with VIP tier exclusivity & stacking restrictions; extend Shipping with area/PIN search |
| **Customers (`/customers`)** | [CustomersPage.tsx](file:///c:/Users/visha/VIDEYA/apps/admin/src/pages/CustomersPage.tsx) | Implemented (Basic) | Extend customer drawer with VIP tier/progress, review history, return/refund history, support tickets, strict PII masking |
| **Analytics (`/analytics`) -> SELLING & GST COUNT** | [AnalyticsPage.tsx](file:///c:/Users/visha/VIDEYA/apps/admin/src/pages/AnalyticsPage.tsx) | Partial | Expand/add dedicated **Selling & GST Count** module (`/selling-gst`): CGST/SGST/IGST split, charge-wise taxes, 8 date filters (`Today`, `Yesterday`, `7d`, `30d`, `This Month`, `Previous Month`, `Financial Year`, `Custom`), separated courier charges vs customer delivery fee collected, gateway/marketing/return/operating expenses, estimated gross/net profit, full graph suite, CSV/invoice export, `INSUFFICIENT DATA TO CALCULATE` guard |
| **Returns (`/returns`)** | [ReturnsPage.tsx](file:///c:/Users/visha/VIDEYA/apps/admin/src/pages/ReturnsPage.tsx) | Basic table only | Extend with Verification Queue, **Video Evidence player**, **Linked Invoice viewer**, Request More Evidence action, Pickup scheduling, Inspection recording, Refund status lifecycle (`requested -> approved -> initiated -> processing -> completed | failed`), audit trail |
| **Review Management** | None | **Missing** | New `/reviews` module: Review list, search/filters, approve/reject/flag with mandatory reason, verified purchase check, product rating trends, fabric/fit/quality complaint analytics |
| **Invoices & Email Management** | None | **Missing** | New `/invoices-emails` module: Invoice directory, order-linked GST invoice & credit note viewer, download, email delivery history (`queued/sent/delivered/failed/bounced`), failed email filters, resend action |
| **Admin Support Queue** | None | **Missing** | New `/support` module: Live support queue, filters, agent assignment, priority/escalation, chat history, internal notes, resolve/reopen, response & resolution time analytics, callback requests |
| **Admin VIP & Loyalty Management** | None | **Missing** | New `/vip-loyalty` module: VIP member directory, expiring/expired filters, configurable milestones/activity policy/benefits, discount stacking guards, manual corrections with mandatory audit reason |
| **FAQ Content Manager** | None | **Missing** | Manage Homepage FAQ categories/Q&As & Learning Center status inside Admin (e.g., `/homepage-editor` tab or `/faqs`) |
| **Staff & Roles, Activity Logs, Settings** | Built (Milestone 5) | Implemented | Extend Staff invite/provisioning UI (`OWNER` creates/invites pre-provisioned Admin accounts; zero public admin registration); extend Settings with configurable GST/courier/VIP rule readouts (no secrets) |

---

## 3. Existing API, Integration & Database Dependency Analysis

1. **Contract Envelope Standard (`docs/API_CONTRACTS.md`):**
   - Base path: `/api/v1/...`
   - Envelope: `{ "success": boolean, "data": T, "error": { "code": string, "message": string, "details"?: {} } | null, "meta"?: PaginationMeta }`
   - Both `apps/customer/src/lib/apiClient.ts` and `apps/admin/src/services/adminApiClient.ts` already enforce this envelope cleanly.
2. **Backend (`backend/*`, `services/python/*`):**
   - Currently empty (`0` Express/Fastify routes, `0` FastAPI endpoints). Every API endpoint required by Customer Storefront (catalog, auth, cart/checkout GST calculation, Cashfree payment orders, invoices, Shiprocket tracking, delivery OTP, reviews, returns + signed video upload, support/chat/queue, VIP pass, FAQ) and Admin Panel (`/api/v1/admin/*`) is **Pending Backend Work**.
3. **Database (`supabase/*`):**
   - Currently empty (`0` tables, `0` RLS policies, `0` migrations). Note `apps/admin/docs/ADMIN_DATABASE_HANDOFF_REQUIREMENTS.md` already outlines initial admin tables (`products`, `product_variants`, `stock_movements`, `pre_order_*`, `collections`, `drop_schedules`, `homepage_schemas`, `orders`, `shipments`, `return_requests`, `discounts`, `financial_expenses`, `admin_staff`, `admin_activity_logs`, `store_settings`).
   - New database entities needed across backend/DB handoff: `customers`, `customer_addresses`, `gst_tax_rules` / `hsn_codes`, `invoices`, `credit_notes`, `email_delivery_logs`, `delivery_otp_verifications`, `product_reviews`, `return_video_evidence`, `refund_transactions`, `support_tickets`, `support_messages`, `callback_requests`, `faq_entries`, `vip_policies`, `vip_memberships`, `vip_milestone_history`.
4. **Integrations (`integrations/*`):**
   - Planned: Cashfree (payments/refunds/settlement fees), Shiprocket (AWB/tracking/reverse pickup/delivery confirmation), Cloudinary (product + review photo + return video signed uploads), Notifications/SMTP (invoice & status emails).
   - Newly required in Master Prompt: **Google Maps / Places API** (restricted browser key via `VITE_GOOGLE_MAPS_API_KEY` + backend geocoding/validation) and **Telephony/Callback provider contract** (UI captures callback requests cleanly; clearly marks live calling as integration-dependent).

---

## 4. Strict File Authorization Boundaries

| Path Pattern | Permission Level | Policy |
|---|---|---|
| `apps/customer/**` | **Authorized (Vishal)** | Customer frontend components, pages, hooks, contexts, services, types, fixtures, and customer docs (`apps/customer/docs/**`) |
| `apps/admin/**` | **Authorized (Vishal)** | Admin frontend modules, components, contexts, services, types, fixtures, and admin docs (`apps/admin/docs/**`) |
| `backend/**`, `services/python/**` | **FORBIDDEN (Dev)** | Document API contracts only; zero edits |
| `supabase/**`, `integrations/**` | **FORBIDDEN (Sadar)** | Document schema, RLS, and SDK integration requirements only; zero edits |
| Root files (`docs/**`, root `/*.md`, `.env*`, `package-lock.json`) | **STOP & ASK** | Any shared/root edits require explicit user approval first |

### Items Flagged for User Confirmation Before Phase 1
1. **Design Token Palette (`tokens.css`):** Keep existing **Three-Color Identity** (`#D8E2EB` Ice Blue, `#134371` Deep Blue, `#DB0D75` Fuchsia Pink, `#FFFFFF` White) across all new Customer & Admin UI rather than introducing conflicting black/electric-blue colors, preserving visual continuity with the storefront and existing 15 admin pages. *(Brand statement "WEAR YOUR CONFIDENCE." can be incorporated alongside existing copy.)*
2. **Documentation Location:** Keep Phase 0–12 reports and all 11 required API/DB handoff docs inside `apps/customer/docs/` and `apps/admin/docs/` (strictly complying with Section 2 & Section 22) OR confirm whether root `docs/` / root `*.md` files are explicitly authorized.
3. **Customer-to-Admin Gateway Navigation:** Use `VITE_ADMIN_APP_URL` (default `http://localhost:5174/login` in local dev) when choosing Admin access from Customer `/login`, keeping `apps/customer` and `apps/admin` cleanly separated while giving users direct one-click routing.

---

## 5. Exact Files Likely to Require Changes / Creation

### Inside `apps/customer/`
- `src/App.tsx` — New routes: `/login`, `/register`, `/forgot-password`, `/account/*`, `/checkout`, `/orders/:id`, `/support`, `/help-center`, `/faq`, `/vip-pass`
- `src/context/CustomerAuthContext.tsx` *(new)* — Session token/user state (zero password storage), role separation notice
- `src/services/` *(new service modules alongside `catalogService.ts`)* — `authService.ts`, `accountService.ts`, `checkoutBillingService.ts`, `orderTrackingService.ts`, `reviewService.ts`, `returnService.ts`, `supportService.ts`, `vipService.ts`, `faqHelpService.ts`
- `src/types/` *(new domain contracts)* — `auth.ts`, `billing.ts`, `order.ts`, `review.ts`, `return.ts`, `support.ts`, `vip.ts`
- `src/data/` *(new clearly flagged Dev Fixture modules)* — Checkout/order/review/return/support/FAQ/VIP preview fixtures for isolated UI testing (never claimed as live transactions)
- `src/pages/`: `AuthPage.tsx` (Login/Register/Forgot + Admin Gateway), `AccountPage.tsx`, `CheckoutPage.tsx`, `OrderDetailPage.tsx`, `ReturnsPage.tsx`, `SupportPage.tsx`, `LearningCenterPage.tsx`, `VipPassPage.tsx`
- `src/components/layout/Navbar.tsx`, `Footer.tsx`, `StorefrontDrawers.tsx` — Authenticated user menu, Checkout link in Cart drawer, FAQ & Learning Center links
- `src/components/home/FaqSectionBand.tsx` *(new)* — Homepage categorized searchable FAQ section
- `src/components/checkout/BillingBreakdownCard.tsx`, `AddressMapPicker.tsx` *(new)*
- `src/components/reviews/ProductReviewsSection.tsx` *(new, wired into `ProductDetailPage.tsx`)*
- `docs/` *(new Customer API & domain handoff docs)*

### Inside `apps/admin/`
- `src/App.tsx` — Auth guard + `/login` route + new admin routes (`/selling-gst`, `/reviews`, `/invoices-emails`, `/support`, `/vip-loyalty`)
- `src/context/AdminAuthContext.tsx` — Add backend JWT sign-in flow UI (alongside explicit dev role simulator banner) + expand `AdminPermission` union cleanly
- `src/types/admin.ts`, `src/services/adminApiClient.ts`, `src/context/AdminStoreContext.tsx`, `src/fixtures/adminFixtures.ts` — Add GST/Selling count ledger types, reviews, video returns, invoices/emails, support queue, VIP rules, FAQs
- `src/components/layout/AdminLayout.tsx` — Organize sidebar cleanly with Selling & GST Count, Reviews, Invoices & Emails, Support Queue, VIP & Loyalty, Logout/Session control
- `src/pages/AdminLoginPage.tsx` *(new)* — Owner-provisioned Admin sign-in & password recovery UI (no public signup)
- `src/pages/SellingGstPage.tsx` *(new)* — Dedicated `SELLING & GST COUNT` financial & GST ledger with charts, 8 time presets, expenses, profit guard (`INSUFFICIENT DATA TO CALCULATE`), CSV/invoice export
- `src/pages/ReviewsPage.tsx` *(new)* — Moderation queue + fabric/fit/quality complaint analytics
- `src/pages/InvoicesEmailsPage.tsx` *(new)* — GST invoice & credit note directory + provider email delivery status + resend UI
- `src/pages/SupportAdminPage.tsx` *(new)* — Live ticket queue, chat transcript, internal notes, assignment/escalation, callbacks, SLA metrics
- `src/pages/VipLoyaltyPage.tsx` *(new)* — VIP tier configuration, expiring/expired members, campaign rules, manual audit adjustments
- Extend existing pages cleanly: `OrdersPage.tsx` (GST breakdown, Delivery OTP status, PIN/map view), `ReturnsPage.tsx` (video player, linked invoice, inspection/refund lifecycle), `CustomersPage.tsx` (VIP, tickets, reviews, returns), `HomepageEditorPage.tsx` (FAQ manager tab), `StaffRolesPage.tsx` (Owner pre-provisioned invite flow)
- `docs/` — Remaining handoff & audit/progress/completion documentation
