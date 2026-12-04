# VIDEYA — MASTER IMPLEMENTATION PLAN (PHASES 0–12)

**Working Branch:** `feature/fe-stylish-3d-winterwear`  
**Authorized Directories:** `apps/customer/` and `apps/admin/`  
**Verification Standard per Milestone:** `tsc --noEmit` + `vite build` + multi-viewport Chromium/Edge browser verification (Desktop `1440px`, Tablet `768px`, Mobile `390px`) + clean `git status` diff review + verified commit & push.

---

## Handoff Documentation Plan (11 Required Documents)

Placed in authorized `docs/` folders (`apps/customer/docs/` & `apps/admin/docs/` unless root `docs/` approval is granted):
1. `CUSTOMER_API_REQUIREMENTS.md` (`apps/customer/docs/`)
2. `ADMIN_API_REQUIREMENTS.md` (`apps/admin/docs/` — extending `ADMIN_API_CONTRACT_REQUIREMENTS.md`)
3. `AUTHENTICATION_HANDOFF.md` (`apps/admin/docs/`)
4. `BILLING_GST_HANDOFF.md` (`apps/customer/docs/`)
5. `RETURNS_REFUNDS_HANDOFF.md` (`apps/admin/docs/`)
6. `DELIVERY_OTP_MAPS_HANDOFF.md` (`apps/customer/docs/`)
7. `INVOICE_EMAIL_HANDOFF.md` (`apps/admin/docs/`)
8. `CUSTOMER_SUPPORT_HANDOFF.md` (`apps/customer/docs/`)
9. `VIP_LOYALTY_HANDOFF.md` (`apps/admin/docs/`)
10. `DATABASE_REQUIREMENTS.md` (`apps/admin/docs/` — consolidated Supabase SQL/RLS requirements)
11. `API_INTEGRATION_STATUS.md` (`apps/admin/docs/` — live tracker of Verified / Proposed / Missing / Fixture-backed endpoints)

---

## Milestone Sequence

### Phase 0 — Full Project Audit *(Completed)*
- Deliverables: `MASTER_PROJECT_AUDIT.md`, `MASTER_IMPLEMENTATION_PLAN.md`.
- Exit Gate: User confirms design-token preference, doc path preference, and approves transition to Phase 1.

### Phase 1 — Customer & Admin Authentication UI + Handoff
- **Customer (`apps/customer/`):** `AuthPage.tsx` (Customer Login, Customer Registration with live password strength meter & 5 checks, Forgot Password), `CustomerAuthContext.tsx`, Customer vs Admin Gateway selector linking to Admin Portal (`VITE_ADMIN_APP_URL`), update `StorefrontDrawers.tsx` & `Navbar.tsx`.
- **Admin (`apps/admin/`):** `AdminLoginPage.tsx` (Owner-provisioned Admin sign-in only, no public signup, zero hardcoded passwords, forgot-password request UI, lockout feedback) + explicit dev simulator toggle clearly flagged for local testing.
- **Handoff Doc:** `AUTHENTICATION_HANDOFF.md`.

### Phase 2 — Customer Profile, Saved Addresses & My Orders + Order Tracking
- **Customer (`apps/customer/`):** `AccountPage.tsx` (Profile edit, Saved Addresses manager, quick links to Orders/Wishlist/Returns/Refunds/Invoices/VIP/Support/Logout), `OrdersPage.tsx` & `OrderDetailPage.tsx` (all order fields, state-gated actions, 7-stage backend-event timeline without fabricated timestamps).

### Phase 3 — Checkout, Flipkart-Style GST Billing & Invoice UI
- **Customer (`apps/customer/`):** `CheckoutPage.tsx` (Cart summary, address selection, discount/VIP code submission, Cashfree checkout initiation CTA), `BillingBreakdownCard.tsx` (SKU, HSN, unit price, discount, delivery/packaging/other fees, taxable amount, CGST/SGST/IGST split, tax-inclusive vs exclusive clarity, server-validation guard when backend tax engine is unavailable), `InvoiceViewModal.tsx`, wire Cart Drawer `"Proceed to Checkout"` to `/checkout`.
- **Handoff Docs:** `BILLING_GST_HANDOFF.md`, `CUSTOMER_API_REQUIREMENTS.md`.

### Phase 4 — Admin SELLING & GST COUNT Module
- **Admin (`apps/admin/`):** New `SellingGstPage.tsx` (`/selling-gst`) + extended `AdminLayout.tsx` & `AdminStoreContext.tsx`: Sales metrics, GST split (CGST/SGST/IGST + product/charge tax view), 8 date range presets, separated COGS / courier charges vs delivery fee collected / packaging / gateway / marketing / return / operating expenses, gross & net profit waterfall, full SVG chart suite, CSV export, strict `INSUFFICIENT DATA TO CALCULATE` banner whenever server cost/tax rows are incomplete.
- **Handoff Doc:** Update `ADMIN_API_REQUIREMENTS.md`.

### Phase 5 — Customer Product Reviews & Ratings *(Completed in Customer Frontend — `d5be140`)*
- **Customer (`apps/customer/`):** `ProductReviewsSection.tsx` on `ProductDetailPage.tsx` (rating distribution, Verified Purchase badges, photo gallery, fabric/fit/quality feedback bars, backend eligibility check via `getEligibleReviewItems()`, duplicate guard) + My Reviews history in `/account/reviews`.

### Phase 6 — Admin Product Review Management & Moderation *(Completed in Admin Frontend)*
- **Admin (`apps/admin/`):** `ReviewsPage.tsx` (`/reviews`) with 7 KPI summary cards, search/filters, sorting, pagination, bulk approve/reject confirmation dialogs, `ReviewDetailsDrawer`, `ReviewImageLightbox`, report dismissal, official `VIDEYA OFFICIAL RESPONSE` composer/preview, `ProductRatingInsightsTab`, RBAC (`OWNER`/`MANAGER`/`CONTENT_STAFF`/`ORDER_STAFF`/`INVENTORY_STAFF`), and cross-module navigation into Products/Customers/Orders/Activity Logs. Handoff: `PHASE_6_REVIEW_MANAGEMENT_BACKEND_HANDOFF.md`.

### Phase 7 (Originally Phase 6) — Returns, Replacements & Refunds + Video Proof Workflow
- **Customer (`apps/customer/`):** `ReturnsPage.tsx` (`/account/returns`) initiated from eligible delivered orders: item/size/qty/reason, auto-linked original invoice, Video Evidence Uploader (MP4/WebM/MOV checks, size validation, upload progress, preview before submit, error handling, non-public signed storage notice) + replacement/refund status lifecycle view.
- **Admin (`apps/admin/`):** Extend `ReturnsPage.tsx` with Verification Queue drawer, Video Evidence player, Linked Invoice viewer, Request More Evidence modal, Pickup Scheduling, Inspection Outcome entry, and Cashfree refund lifecycle (`requested -> approved -> initiated -> processing -> completed | failed`) requiring authorized backend confirmation.
- **Handoff Doc:** `RETURNS_REFUNDS_HANDOFF.md`.

### Phase 7 — Google Maps Address Selection & Delivery Verification PIN / OTP
- **Customer (`apps/customer/`):** `AddressMapPicker.tsx` supporting Google Places Autocomplete (when `VITE_GOOGLE_MAPS_API_KEY` is configured), browser geolocation with explicit consent, pin drop + full manual fallback (`Full name`, `Mobile`, `House/flat`, `Street`, `Locality`, `City`, `State`, `PIN code`, `Landmark`, coordinates), and Delivery OTP instructions & verified badge on `OrderDetailPage.tsx`.
- **Admin (`apps/admin/`):** Extend `OrdersPage.tsx` & `ShippingPage.tsx` with PIN/city/area search, delivery location map preview, pickup hubs, area analytics, and Delivery OTP status/timestamp/failed-attempt/exception readout (never showing plaintext OTP).
- **Handoff Doc:** `DELIVERY_OTP_MAPS_HANDOFF.md`.

### Phase 8 — Invoice & Email Delivery Management (Customer + Admin)
- **Customer (`apps/customer/`):** Invoice history tab in `/account`, GST invoice + credit note detail modal, email delivery status tag.
- **Admin (`apps/admin/`):** `InvoicesEmailsPage.tsx` (`/invoices-emails`) with invoice & credit note directory, email delivery history (`queued | sent | delivered | failed | bounced`), failed filter, and backend-mediated Resend trigger.
- **Handoff Doc:** `INVOICE_EMAIL_HANDOFF.md`.

### Phase 9 — Customer Support, Chatbot, Queue & Callback
- **Customer (`apps/customer/`):** `SupportPage.tsx` (`/support`) + Chatbot drawer (routine VIDEYA Q&A using approved copy; blocks refund/order overrides; escalates to ticket), Ticket creation + history, Queue position/priority display, Chat thread, Callback request form (explicitly marked as telephony-provider dependent).
- **Admin (`apps/admin/`):** `SupportAdminPage.tsx` (`/support`) with live incoming queue, priority/status filters, customer & order sidebar, chat transcript, internal notes, agent assignment, escalate/resolve/reopen, response & resolution time analytics.
- **Handoff Doc:** `CUSTOMER_SUPPORT_HANDOFF.md`.

### Phase 10 — Homepage FAQ & Customer Learning Center
- **Customer (`apps/customer/`):** `FaqSectionBand.tsx` on `HomePage.tsx` (9 required categories + instant search, backed by storefront FAQ API/admin-published config), `LearningCenterPage.tsx` (`/help-center` with 11 step-by-step interactive visual guides accessible from Navbar, Footer, Account, Orders, Support).
- **Admin (`apps/admin/`):** Add FAQ Management panel (tab inside `HomepageEditorPage.tsx` or dedicated sub-view) so Admin updates FAQs without modifying Customer source files.

### Phase 11 — VIDEYA VIP PASS (Loyalty System)
- **Customer (`apps/customer/`):** `VipPassPage.tsx` (`/account/vip` & Account summary): membership tier (`Regular` / `Loyal` / `Elite` / `VIP`), qualifying order counter, progress bar, configurable benefits, inactivity/expiry reminder banners, history.
- **Admin (`apps/admin/`):** `VipLoyaltyPage.tsx` (`/vip-loyalty`): VIP customer directory, tier & expiring/expired filters, milestone/activity/benefit policy config UI, financial controls (max discount, eligible products, min order, stacking blocks), manual adjustments with mandatory reason & audit trail. Extend `CustomersPage.tsx` & `DiscountsPage.tsx`.
- **Handoff Docs:** `VIP_LOYALTY_HANDOFF.md`, `DATABASE_REQUIREMENTS.md`, `API_INTEGRATION_STATUS.md`.

### Phase 12 — Final Integration & Full Regression QA
- Verify all workflows end-to-end across Desktop (`1440px`), Tablet (`768px`), and Mobile (`390px`) in Chromium/Edge (`0` console/page errors, `0` horizontal overflow).
- Run `tsc --noEmit` & `vite build` on both apps.
- Deliver `MASTER_COMPLETION_REPORT.md` & verify final GitHub push.
