# Backend-to-Frontend Compatibility Summary

**Inspected Frontend Baseline:** `feature/fe-stylish-3d-winterwear` @ `d2ca5854957330d521a215881f1e01f3661ff418`  
**References Inspected:**
- `apps/customer/src/lib/apiClient.ts` & `apps/customer/src/services/*.ts`
- `apps/admin/src/services/adminApiClient.ts` & `apps/admin/src/services/*.ts`
- `apps/customer/docs/FRONTEND_BACKEND_READINESS.md` & `COMPLETE_FRONTEND_AUDIT_REPORT.md`
- `apps/admin/docs/FRONTEND_BACKEND_READINESS.md` & `COMPLETE_FRONTEND_AUDIT_REPORT.md`

---

## 1. Confirmed Compatible Contracts (Preserved in Phase 1)
- **Versioned Base Prefix:** Both Customer (`apiClient.ts`) and Admin (`adminApiClient.ts`) default to `http://localhost:5000/api/v1`. Phase 1 registers `/api/v1`.
- **Response Envelope:** Both apps require `{ success: true, data, error: null, meta? }` and `{ success: false, data: null, error: { code, message, details } }` with `Content-Type: application/json`. Implemented cleanly in `src/utils/response.ts` and `src/middleware/errorHandler.ts`.
- **CORS & Headers:** Customer (`http://localhost:5173`) and Admin (`http://localhost:5174`) send `credentials: 'include'`, `Accept: application/json`, `Content-Type: application/json`, and `Idempotency-Key` (Checkout order submit). Explicitly allowed in `src/middleware/security.ts`.
- **401 & Error Handling:** Both apps trigger `setCustomerUnauthorizedHandler` / `setAdminUnauthorizedHandler` on HTTP `401` (non-login routes) and extract `payload.error.code` and `payload.error.message`.

## 2. Database & External Provider Dependencies (Owned by Sadar)
- `database` branch (`0dea171`) currently contains only `.gitkeep` scaffolds under `supabase/` and `integrations/`.
- Phase 2+ backend modules depend on Sadar delivering:
  1. Supabase Auth configuration + PostgreSQL migrations & RLS (`customers`, `customer_addresses`, `admin_staff`, `admin_activity_logs`, `otp_challenges`, catalog, inventory, orders, GST, invoices, payments, webhooks, shipments, reviews, finance).
  2. Provider connectivity modules in `integrations/{cashfree,shiprocket,cloudinary,notifications}/`.

## 3. Remaining Contract Mismatches to Resolve Before Phase 2+ Implementation
1. **Default Address Endpoint Doc vs Code:** `apps/customer/docs/FRONTEND_BACKEND_READINESS.md` (§3) lists `PATCH /customer/addresses/:id/default`, whereas `CustomerAddressesPage.tsx` calls `PATCH /customer/addresses/:addressId` with `{ isDefault: true }`.
2. **Finance Pagination & Breakdown Arrays:** `sellingGstService.ts` expects bare arrays from `/admin/finance/{products,orders,expenses}` and hardcodes `byCategory: []` & `paymentMethods: []`, whereas `PHASE_4_SELLING_GST_BACKEND_HANDOFF.md` specifies paginated `/products` & `/orders`.
3. **Reported Reviews Endpoint:** `PHASE_6_REVIEW_MANAGEMENT_BACKEND_HANDOFF.md` specifies `GET /admin/review-reports`, whereas `ReviewsPage.tsx` queries `GET /admin/reviews?status=reported&reportedOnly=true`.
4. **Admin `PUT` vs `PATCH`:** `ADMIN_API_CONTRACT_REQUIREMENTS.md` lists `PUT /admin/homepage/draft` and `PUT /admin/settings`, while `adminApiClient.ts` currently exposes `get`, `post`, `patch`, `delete`.
5. **Password Policy Client vs Server:** `AdminLoginPage.tsx` checks `length >= 10` on recovery reset while `ADMIN_AUTHENTICATION_HANDOFF.md` requires mixed-case + digit + symbol.
