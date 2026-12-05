# Unresolved Architectural & Contract Decisions

Phase 1 intentionally leaves business and authentication contracts open for explicit team signoff (Dev, Vishal, Sadar) before Phase 2+ implementation begins.

1. **Authentication Transport (Cookie vs Bearer JWT):**
   - Customer and Admin frontends pass `credentials: 'include'` on API calls (`apiClient.ts`, `adminApiClient.ts`), whereas `ADMIN_API_CONTRACT_REQUIREMENTS.md` §1 mentions `Authorization: Bearer <supabase_jwt>`.
   - Unresolved: Dual `HttpOnly` cookie sessions (`videya_cust_session` + `videya_admin_session`), cookie names, `SameSite=Lax` vs `SameSite=None; Secure` for cross-site production domains, CSRF header/origin policy, session refresh endpoint (`/auth/refresh` vs sliding cookie), and cross-origin `/admin-access` gateway handoff.
2. **Canonical Status Enums:**
   - Customer `CustomerOrderStatus` (`placed | payment_confirmed | processing | packed | shipped | out_for_delivery | delivered | cancelled | returned`) vs Admin `OrderStatus` (`pending | confirmed | processing | ready_for_dispatch | shipped | delivered | cancelled`).
   - Customer `PaymentStatus` vs Admin `PaymentStatus` (adds `authorized`), and 4-state vs 6-state refund lifecycle.
   - Customer `ReviewModerationStatus` (Title-Case) vs Admin (lowercase + `reported`).
3. **Cashfree Session & Unpaid Stock Holds:**
   - Drop-in SDK (`paymentSessionId`) vs hosted redirect (`paymentGatewayUrl` + return URL), `POST /checkout/payments/verify` JSON schema, unpaid stock-hold release TTL, and COD/retry cart-clear rules.
4. **Cloudinary Signed Upload & Confirmation:**
   - Exact response JSON for `POST /customer/reviews/:reviewId/images/upload-intent` and `/admin/media/upload-intent`, plus `/images/confirm` vs webhook persistence.
5. **Guest Checkout Quote & Billing DTO Alignment:**
   - Whether `POST /checkout/quote` and `GET /checkout/payment-methods` allow unauthenticated `addressId: null` calls on Checkout mount or return `401`/`422`.
   - Whether `CheckoutBillingQuote` (`productMrpTotalInr`, `otherChargesInr`) and `OrderBillingBreakdown` (`productSubtotalInr`, `otherFeeInr`) remain distinct per-endpoint shapes.
6. **Invoices, Contact Verification, Cancellations & Returns:**
   - `GET /customer/orders/:orderId/invoice` format (JSON signed PDF URL vs stream) and B2B buyer `GSTIN` scope.
   - `POST /auth/verify-contact` schema and login/checkout blocking rules.
   - Customer self-service cancellation cutoff & `POST /customer/returns` scope.
7. **Admin Finance, Dashboard & RBAC Scopes:**
   - Whether `ORDER_STAFF` and `INVENTORY_STAFF` are allowed on `GET /admin/finance/overview`, `/sales-trends`, and `/gst-summary`.
   - Whether `INVENTORY_STAFF` receives `products:cost_read` or `OWNER` keeps exclusive COGS access.
   - Whether `GET /admin/dashboard/summary` supports all 5 roles via `dashboard:view` (matching `DashboardPage.tsx`) or `OWNER`/`MANAGER` only.
8. **Notification / OTP Providers:**
   - Email/SMTP and SMS OTP provider selection and `.env.example` variable definitions (with Sadar).
