# VIDEYA — FRONTEND MASTER BACKLOG & ROADMAP REGISTER

**Maintained by:** Vishal (Frontend)
**Repository:** `https://github.com/debasmithrout/VIDEYA.git`
**Baseline Branch:** `feature/fe-stylish-3d-winterwear`
**Last Updated:** 2026-12-21 (Phase 9.6 Completion)

> **Honesty Rule:** Every item below represents planned future work or pending backend/Supabase capabilities. Zero non-functional buttons, simulated toggles, or fake persistence controls are exposed in the active v1.0 Admin Panel.

---

## Master Backlog Registry (Section 43 Items A–L)

| ID | Feature / Initiative | Current Status | Owner | Backend / Infra Dependencies | Target Phase |
| --- | --- | --- | --- | --- | --- |
| **A** | **Admin Dark Mode** (`Header` Sun/Moon quick toggle + `Light / Dark / System` persistence) | Roadmap / Deferred (Explicitly disclosed read-only as `Light (Default v1.0)` in Account Settings) | Vishal (FE) | None strictly required for UI tokens; optional per-staff preference API if cross-device sync is wanted | Post-Phase 9.6 Theme Upgrade |
| **B** | **Liquid Glass UI Design System** (`Light Standard` .. `System Liquid Glass` surface presets) | Roadmap / Pending Compatibility Audit | Vishal (FE) | Compatibility audit required across React 19 upgrade readiness, Tailwind 4 backdrop-filter/surface layers, WebGL2 GPU fallback, & `prefers-reduced-motion` accessibility | Post-Dark Mode UI Exploration |
| **C** | **Staff Onboarding & Password Security** (`POST /admin/staff/accept-invite`, `POST /admin/auth/change-password`, `must_change_password` rotation) | Pending Backend Contract (Invite email also fails with `503 NOTIFICATIONS_NOT_CONFIGURED` locally without Resend/SMTP) | Dev (BE) + Vishal (FE) | `POST /api/v1/admin/staff/accept-invite`, `POST /api/v1/admin/auth/change-password`, `must_change_password` session claim, configured transactional mailer (Resend/SMTP) | Phase 9.6.1 / Pre-Staging Security |
| **D** | **Active Session Inventory & Manual Session Revocation** | Pending Backend Contract (Suspending a staff account via `PATCH /admin/staff/:staffId/status` cuts off API access; granular per-session kill missing) | Dev (BE) + Vishal (FE) | `GET /api/v1/admin/staff/:id/sessions`, `DELETE /api/v1/admin/staff/:id/sessions/:sessionId` (or bulk revoke endpoint) | Phase 9.6.1 / Security Hardening |
| **E** | **MFA / TOTP Enrollment & Verification Flow** | Telemetry Only (`mfaEnabled` read-only in Staff Directory; no enrollment UI yet) | Dev (BE) + Sadar (DB) + Vishal (FE) | TOTP secret provisioning, recovery codes storage in Supabase, challenge verification endpoints | v1.1 Security Milestone |
| **F** | **Staff Role Reassignment** (`enableStaffRoleReassignment`) | Gated `false` in `V1_ADMIN_SCOPE` (backend middleware + `PATCH /admin/staff/:id/role` not implemented) | Dev (BE) + Vishal (FE) | `PATCH /api/v1/admin/staff/:staffId/role` (strictly OWNER-only, self-downgrade & last-OWNER guarded, audit logged) | v1.1 RBAC |
| **G** | **Browser Settings Persistence & Notification Preferences API** (`enableBrowserSettingsCrud`) | Gated `false` in `V1_ADMIN_SCOPE` (`SettingsReadOnlyPolicyView` renders `Read-Only in v1.0` with zero submit controls) | Dev (BE) + Sadar (DB) + Vishal (FE) | `GET/PUT /api/v1/admin/settings`, notification subscription storage & worker integration | v1.1 Settings |
| **H** | **Live Integration Health Telemetry Endpoint** | Pending Backend Contract (`IntegrationStatusSection` documents ownership honestly with zero fake `Connected` pills or secrets) | Dev (BE) + Vishal (FE) | Authenticated health check endpoint (`Supabase`, `Cashfree`, `Shiprocket`, `Cloudinary`, `Resend/SMTP`) exposing sanitized boolean/latency states only | Staging / Ops Monitoring |
| **I** | **Server-Side Activity Log Filtering, Pagination & CSV Export** | Client-side filtering & inspection implemented; server pagination & CSV download pending | Dev (BE) + Vishal (FE) | Query params (`role`, `resourceType`, `action`, `from`, `to`, `cursor/page`, `limit`) on `/admin/logs` + `GET /api/v1/admin/logs/export` | Phase 9.6.1 / v1.1 Compliance |
| **J** | **Deferred v1.1 Commerce & Merchandising Modules** (`Customers CRM`, `VIP Loyalty`, `Discounts`, `Homepage Editor`, `Lookbook CMS`, `Restock Demand`, `Style Gallery`, `Numeric Sizes`) | All gated `false` in `V1_ADMIN_SCOPE` (`v1ScopeAlignment.test.tsx` + `CustomersPage` `?preview=qa` locked strictly behind `DEV \|\| __VIDEYA_PREVIEW_DEMO__`) | Dev (BE) + Vishal (FE) | Corresponding `/admin/customers`, `/admin/discounts`, CMS, restock demand, & style gallery persistence contracts | v1.1 Release |
| **K** | **Phase 9.6.1 Integration Hardening & Combined `testing` Merge Verification** | Pending User Approval (Phase 9.6 stops before starting 9.6.1) | Vishal + Dev + Sadar | Backend parity check against `origin/backend`, local/staging Supabase E2E with live auth cookies & mail configuration | Phase 9.6.1 |
| **L** | **Production Hosting & Domain Promotion** | On Hold until v1.0 Staging E2E & Payment Gateway Sign-off | Vishal + Owner | Custom domain purchase (`Resend`), Cashfree KYC/production keys, Supabase production RLS cutover, promotion from Preview/Placeholder | Production Launch |

---

## Verification Notes
- All `V1_ADMIN_SCOPE` feature flags remain defaulted to `false` for v1.0 builds (`VITE_ENABLE_V1_1_FEATURES` unset).
- Production bundles (`tsc -b && vite build`) block QA fixture previews (`isDevFixtureModeEnabled()` returns `false` when `!import.meta.env.DEV && !__VIDEYA_PREVIEW_DEMO__`).
