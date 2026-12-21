# VIDEYA — Google SMTP Local Integration Report

**Date:** 2026-12-21

**Branch:** `feat/be-google-smtp-local-testing` (base: `testing` @ `6752ac36dcd3c9ba9fe61c40b78ea93b3325a998`)

**Scope:** Backend-only (`backend/`). Zero modifications to `apps/customer/`, `apps/admin/`, `supabase/`, or SMS providers.

**Verdict:** **`GOOGLE SMTP IMPLEMENTED — LIVE VERIFICATION PENDING`** (awaiting private Google App Password for `videyastore@gmail.com` in `backend/.env` and approved 3–4 test recipient addresses).

---

## 1. Phase 1 Read-Only Audit Summary

- **Existing Architecture:** Fastify 5 + TypeScript (`backend/src/modules/notifications/{resendTransport.ts,templates.ts,transactionalEmailService.ts}` + `backend/src/modules/outbox/*`).
- **Actual Template Inventory (`backend/src/modules/notifications/templates.ts`):** **18 builder functions** covering **19 logical email types** (`buildOrderPackedOrShippedEmail` handles both packed & shipped):
  1. `buildWelcomeEmail`
  2. `buildEmailVerificationOtpEmail`
  3. `buildPasswordRecoveryEmail`
  4. `buildPasswordChangedEmail`
  5. `buildAccountSecurityAlertEmail`
  6. `buildOrderConfirmedEmail`
  7. `buildPaymentConfirmedEmail`
  8. `buildOrderCancelledEmail`
  9. `buildOrderPackedOrShippedEmail` (packed + shipped)
  10. `buildOrderOutForDeliveryEmail`
  11. `buildOrderDeliveredEmail`
  12. `buildReturnRequestedEmail`
  13. `buildReturnDecisionEmail`
  14. `buildReturnPickupEmail`
  15. `buildRefundStatusEmail`
  16. `buildAdminNewOrderAlertEmail`
  17. `buildAdminFailedEmailAlertEmail`
  18. `buildAdminOperationalSecurityAlertEmail`
- All existing templates use `renderVideyaLayout()` (black/white/Electric Blue branding, `escapeHtml()`, `sanitizeActionUrl()`, HTML + plain-text fallback). Zero templates were recreated.

---

## 2. Implementation Summary

- **Installed:** `nodemailer` + `@types/nodemailer` inside `backend/`.
- **Created:**
  - `backend/src/modules/notifications/smtpTransport.ts` — Nodemailer Google SMTP transport enforcing STARTTLS port `587` (`requireTLS: true`, `tls: { rejectUnauthorized: true }`), `EMAIL_LIVE_SEND_ENABLED=true`, strict non-production `EMAIL_ALLOWED_RECIPIENTS` allowlist, CRLF header-injection blocking, PDF attachments, retryable vs permanent error normalization, zero secret/OTP/body logging.
  - `backend/src/modules/notifications/emailTransportRouter.ts` — Single interchangeable router selecting **exactly one** provider (`smtp`, `resend`, `mock`, or `disabled`), preventing dual-sending.
  - `backend/tests/googleSmtpTransport.test.ts` — 7 unit/security tests.
- **Modified:**
  - `backend/src/config/env.ts` — Added validated `EMAIL_PROVIDER`, `SMTP_*`, `EMAIL_LIVE_SEND_ENABLED` (default `false`), `EMAIL_ALLOWED_RECIPIENTS`, `EMAIL_TIMEOUT_MS` (default `15000`).
  - `backend/src/modules/auth/ports.ts` — Widened `TransactionalEmailResult.provider` to `'resend' | 'smtp' | 'mock'`.
  - `backend/src/integrations/providerLoader.ts` — Routed `sendTransactionalEmail` through `emailTransportRouter` (preserving existing Resend behavior 100%).
  - `backend/.env.example` — Added commented placeholder keys (zero real credentials).

---

## 3. Verification Results

- **Backend `typecheck`:** **PASS** (`tsc --noEmit -p tsconfig.json`)
- **Backend Vitest:** `32/33` untouched suites passed (`147` tests in parallel run) + `googleSmtpTransport.test.ts` (**`7/7` PASS**, `31ms`), `transactionalEmailTemplates.test.ts` (**`2/2` PASS**, `41ms`), and `transactionalEmailWorkflows.test.ts` (**`6/6` PASS**, `833ms` standalone after transient parallel `5073ms` timeout).
- **Backend `build`:** **PASS** (`tsc -p tsconfig.json`)
- **`git diff --check`:** **PASS** (exit `0`)
- **Live SMTP / Inbox Delivery:** **NOT EXECUTED** (`SMTP_PASSWORD` not yet configured in `backend/.env`; `EMAIL_LIVE_SEND_ENABLED=false`).

---

## 4. Next Steps to Run Controlled Live Verification (Dev Manual Setup)

1. Enable **2-Step Verification** on `videyastore@gmail.com` (`https://myaccount.google.com/security`).
2. Create an **App Password** named `VIDEYA Local SMTP` (`https://myaccount.google.com/apppasswords`).
3. Add privately to git-ignored `C:\Users\debas\VIDEYA-testing\backend\.env` (never paste into chat or commit):
   ```env
   EMAIL_PROVIDER=smtp
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=587
   SMTP_SECURE=false
   SMTP_REQUIRE_TLS=true
   SMTP_USER=videyastore@gmail.com
   SMTP_PASSWORD=<your-16-char-app-password>
   SMTP_FROM_EMAIL=videyastore@gmail.com
   SMTP_FROM_NAME=VIDEYA
   EMAIL_LIVE_SEND_ENABLED=true
   EMAIL_ALLOWED_RECIPIENTS=<team-email-1>,<team-email-2>
   EMAIL_TIMEOUT_MS=15000
   ```
4. For future **Production Migration to Resend**: switch `EMAIL_PROVIDER=resend` + supply `RESEND_API_KEY` & verified `RESEND_FROM_EMAIL` — **zero code changes** needed in templates, outbox, orders, or auth workflows.
