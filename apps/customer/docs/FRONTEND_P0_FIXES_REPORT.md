# VIDEYA — Customer Frontend P0 Fixes Report

**Branch:** `feature/fe-stylish-3d-winterwear`  
**Owner:** Vishal (Frontend)  
**Scope:** Strictly `apps/customer/**` only (`0` backend, database, migration, or integration modifications).

---

## Fix A — Customer Reviews API Duplicate `/api/v1` Prefix

- **Original Defect:** `apps/customer/src/lib/apiClient.ts` sets `DEFAULT_API_BASE_URL = 'http://localhost:5000/api/v1'` and prepends it via `buildUrl()`. However, `apps/customer/src/services/reviewsService.ts` passed paths beginning with `/api/v1/...`, causing requests to hit `http://localhost:5000/api/v1/api/v1/...`.
- **Files Changed:**
  - `apps/customer/src/services/reviewsService.ts`
- **Actual Implementation:**
  - Stripped `/api/v1` from all 7 `apiClient` endpoint paths while keeping routes, query strings, and request/response schemas intact:
    1. `/products/${encodeURIComponent(productId)}/reviews?${qs}`
    2. `/products/${encodeURIComponent(productId)}/reviews/summary`
    3. `/customer/reviews/eligible-items`
    4. `/customer/reviews` (`POST`)
    5. `/customer/reviews/${encodeURIComponent(created.review.id)}/images/upload-intent`
    6. `/customer/reviews` (`GET`)
    7. `/customer/reviews/order-item/${encodeURIComponent(orderItemId)}`
- **Tests Executed & Results:**
  - `npm --prefix apps/customer run typecheck` (`tsc --noEmit`): **PASS** (Exit 0).
  - `npm --prefix apps/customer run build` (`tsc -b && vite build`): **PASS** (Exit 0 — `1652` modules transformed in `16.08s`).
  - Live headless Edge CDP network trace (`verify_p0_fixes.mjs`): **PASS** — confirmed network request hits `http://localhost:5000/api/v1/products/prod-vdy-01/reviews?...` with zero `/api/v1/api/v1` duplication. *(Note: `apps/customer/package.json` does not define a separate Jest/Vitest `test` script.)*
- **Remaining Limitations:**
  - Auth credentials (`credentials: 'include'` vs Bearer JWT) and Cloudinary signed upload confirmation remain intentionally unchanged pending Dev/Sadar contract confirmation (see Section 3 below).

---

## Fix B — Cart Color Variant Deduplication & Backward Compatibility

- **Original Defect:** `StorefrontContext.tsx`, `StorefrontDrawers.tsx`, and `CheckoutPage.tsx` identified cart items strictly by `(productId, size)`, merging two different colors of the same product and size into a single cart entry and forwarding corrupted checkout quantities under the first color only.
- **Files Changed:**
  - `apps/customer/src/context/StorefrontContext.tsx`
  - `apps/customer/src/components/layout/StorefrontDrawers.tsx`
  - `apps/customer/src/pages/CheckoutPage.tsx`
- **Actual Implementation:**
  - Added pure cart helper functions in `StorefrontContext.tsx`: `normalizeCartColor()`, `getCartItemKey()`, `sanitizePersistedCart()`, `addCartVariantItem()`, `updateCartVariantQty()`, and `removeCartVariantItem()`.
  - Cart item matching now evaluates `(productId, size, normalizeCartColor(colorName))`.
  - Updated `updateCartQuantity(productId, size, delta, colorName?)` and `removeFromCart(productId, size, colorName?)` in `StorefrontContext.tsx`, passing `item.colorName` from every UI action in `StorefrontDrawers.tsx` and `CheckoutPage.tsx`.
  - Updated React list keys in `StorefrontDrawers.tsx` and `CheckoutPage.tsx` (Step 1 and Step 6 summaries) to use `getCartItemKey(item)`.
  - Added `sanitizePersistedCart()` on initial `localStorage` hydration so previously persisted cart items lacking `colorName` hydrate safely with fallback `'Default'` instead of crashing or disappearing.
- **Tests Executed & Results:**
  - Live headless Edge browser E2E (`verify_p0_fixes.mjs`): **PASS**
    - Seeded legacy `localStorage` item missing `colorName` → hydrated safely as `colorName: "Default"`.
    - Added `prod-vdy-01` Size `S` in `Midnight Navy` and `Obsidian Black` → retained two separate rows (`Midnight Navy qty=1`, `Obsidian Black qty=1`, total `3` rows including legacy item).
    - Executed quantity increment on `Obsidian Black` and removal on `Midnight Navy` from `/checkout` → updated ONLY `Obsidian Black` (`qty=2`) and removed ONLY `Midnight Navy`.
- **Remaining Limitations:**
  - Checkout backend persistence (`POST /checkout/orders`) awaits backend implementation.

---

## Pending Backend & Database Contract Decisions (Not Implemented Here)

The following items from Audit Section 5 were intentionally left untouched pending Dev (Backend) and Sadar (Database / Integrations) decisions:

1. **Auth Transport:** Confirm canonical cookie (`HttpOnly` + CORS credentials) vs `Authorization: Bearer <jwt>` transport (and whether `apiClient.ts` defaults `credentials: 'include'`), plus centralized `401` session expiration handling.
2. **Cashfree Checkout SDK / Redirect & Return Verify:** Finalize gateway redirect vs Drop-in JS SDK contract and `POST /api/v1/checkout/payments/verify` behavior on gateway return.
3. **Cloudinary Review Media Upload:** Define exact signed payload fields returned by `POST /customer/reviews/:reviewId/images/upload-intent` and image confirmation endpoint schema.
4. **Billing Model Alignment:** Confirm whether `CheckoutBillingQuote` (`productMrpTotalInr`, `otherChargesInr`) vs `OrderBillingBreakdown` (`productSubtotalInr`, `otherFeeInr`) are normalized or emitted cleanly per endpoint.
5. **Guest Checkout Quote Policy:** Clarify whether `POST /checkout/quote` permits anonymous/PIN-based quotes when `addressId === null` or strictly requires customer login.
6. **Canonical Status Enums:** Align `CustomerOrderStatus`, `PaymentStatus`, and Review moderation status strings (`'Submitted' | 'Pending Moderation' | 'Published' | ...` vs lowercase admin enums) across Customer, Admin, and Supabase.
7. **Unimplemented Customer Modules (Future Phases):** Customer invoice PDF/JSON endpoint (`/customer/orders/:id/invoice`), `/auth/verify-contact`, customer-side `Cancel Order` (`POST /customer/orders/:id/cancel`), and Returns (`Returns & Refunds` workflow).
