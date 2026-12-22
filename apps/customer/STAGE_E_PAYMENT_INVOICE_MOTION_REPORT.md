# VIDEYA — Stage E: Payment & Invoice Motion (Architectural Prep — Blocked on Dev Reference)

**Date:** 2026-12-22
**Branch:** `feature/fe-stylish-3d-winterwear`
**Status:** **`AWAITING_DEV_CHAT_REPLY` (`PAYMENT-001`, `PAYMENT-002`, `PAYMENT-003`)**
**Important:** **NO replacement animation was invented or implemented.** Stage E implementation is blocked until Debasmith (Dev) posts the agreed animation reference and confirms polling/invoice contracts in the shared VIDEYA project chat.

---

## 1. Read-Only Backend Contract Verification (`VIDEYA-testing-worktree/backend/src`)

| Capability | Verified Backend Route | Key DTO / Schema Fields | Auth / Guard | Status |
|---|---|---|---|---|
| Server-side Payment Verification | `POST /api/v1/checkout/payments/verify` | Body: `{ orderId }` · Success envelope (`200`), error codes `400/401/404/422/423/502/503/504` | `requireCustomerAuth` | Verified in `payments/routes.ts` |
| Payment Retry Session | `POST /api/v1/customer/orders/:orderId/retry-payment` | Params: `{ orderId }` · Creates/reuses Cashfree session for retryable order | `requireCustomerAuth` | Verified in `payments/routes.ts` |
| Signed Cashfree Webhook | `POST /api/v1/webhooks/cashfree` | Verifies `x-webhook-signature` + `x-webhook-timestamp` against untouched raw JSON body | Webhook HMAC | Verified in `payments/routes.ts` |
| Customer Order List / Detail | `GET /api/v1/customer/orders`, `GET /api/v1/customer/orders/:orderId` | Includes `orderStatus`, `invoiceNumber: string \| null`, `invoiceAvailable: boolean` | `requireCustomerAuth` | Verified in `orders/routes.ts` |
| Customer Invoice Summary | `GET /api/v1/customer/orders/:orderId/invoice` | `OrderInvoiceSummaryDtoSchema` (`invoiceNumber`, tax totals) | `requireCustomerAuth` | Verified in `orders/routes.ts` |

*(No outdated `/payments/cashfree/verify` assumption remains; `PAYMENT-005` is resolved.)*

---

## 2. Target Motion State Machine (Ready for Dev Reference)

```text
Checkout Submit
  → Payment Initiated (Cashfree SDK)
  → Awaiting Backend Verification (POST /api/v1/checkout/payments/verify — bounded, cancel-on-unmount)
      ├── Verifying / Pending → honest pending UI (never fake success!)
      ├── Failed / Cancelled / Expired → honest retry action via /retry-payment (no duplicate order!)
      ├── 502 / 503 / 504 → Backend unavailable + safe retry
      └── Authoritative Paid Confirmed → Stage E Payment Success Animation (TBD from Dev reference)
            → Invoice Generation Pending (`invoiceAvailable === false`)
            → Invoice Genuinely Ready (`invoiceAvailable === true` via GET /customer/orders/:orderId/invoice)
                → Download Invoice (white paper `data-invoice-paper="true"`) / View Order / Track Order
```

## 3. Non-Negotiable Safety Invariants Preserved

- **Never** trigger payment success from Cashfree SDK callback alone, redirect query params, `localStorage`, timers, or animation completion.
- **Never** compute authoritative tax, GST, shipping, discounts, or final totals client-side.
- **Never** create duplicate orders or duplicate charges on reload.
- Must honor `prefers-reduced-motion`, Light/Dark theme tokens, optional Customer Liquid Glass compatibility (no blur on financial totals or white invoice paper), and mobile/desktop layouts.

## 4. Exact Questions Waiting on Dev (Shared Chat)

1. Share the exact approved payment-success and invoice-generation **animation reference** (`PAYMENT-003`).
2. Confirm maximum polling interval/timeout and whether `GET /customer/orders/:orderId/invoice` returns PDF bytes/signed URL or JSON summary only (printable client preview).
3. Confirm exact `paymentStatus` / `orderStatus` values that authorize showing the success animation vs pending-verification state.
