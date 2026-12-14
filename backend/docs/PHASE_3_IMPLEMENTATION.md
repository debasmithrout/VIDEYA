# VIDEYA — Phase 3: Customer & Shopping Core Implementation Report

**Branch:** `backend`  
**Frontend Baseline Referenced:** `feature/fe-stylish-3d-winterwear` @ `d2ca5854957330d521a215881f1e01f3661ff418`  
**Database Branch Status:** `origin/database` @ `0dea171c48b35565e06dffb3e04e736ffd0484aa` *(scaffolds only; PostgreSQL migrations/RLS belong to Sadar)*

---

## 1. Implemented Modules & Files

| Module | Files | Endpoints Implemented |
|---|---|---|
| Customer Profile | `src/modules/customer-profile/{validators,service,routes}.ts`, `src/modules/auth/{ports,types,supabaseRepositories}.ts` | `GET /api/v1/customer/profile`, `PATCH /api/v1/customer/profile` |
| Public Product Catalog, Categories & Variants | `src/modules/catalog/{types,ports,supabaseRepository,validators,service,routes}.ts` | `GET /api/v1/products`, `GET /api/v1/categories`, `GET /api/v1/products/categories`, `GET /api/v1/products/:idOrSlug`, `GET /api/v1/products/:idOrSlug/variants`, `GET /api/v1/products/:idOrSlug/variants/:variantId` |
| Customer Saved Addresses | `src/modules/customer-addresses/{types,ports,supabaseRepository,validators,service,routes}.ts` | `GET /api/v1/customer/addresses`, `GET /api/v1/customer/addresses/:addressId`, `POST /api/v1/customer/addresses`, `PATCH /api/v1/customer/addresses/:addressId`, `PATCH /api/v1/customer/addresses/:addressId/default`, `DELETE /api/v1/customer/addresses/:addressId` |
| Shopping Cart | `src/modules/cart/{types,ports,supabaseRepository,validators,service,routes}.ts` | `GET /api/v1/cart`, `POST /api/v1/cart/items`, `PATCH /api/v1/cart/items/:itemId`, `DELETE /api/v1/cart/items/:itemId`, `DELETE /api/v1/cart` |
| Composition & Docs | `src/app.ts`, `src/routes/index.ts`, `src/middleware/openapi.ts` | Wires optional `phase3Dependencies`, registers all routes under `/api/v1`, fail-closed `503 DATABASE_SERVICE_UNCONFIGURED` when unconfigured |

---

## 2. Business Rules & Contract Details

### Customer Profile
- Derives identity exclusively from `request.customerAuth.customer` (`requireCustomerAuth`).
- Strictly allows updating only `fullName`, normalized `mobile`, normalized `email`, and HTTPS `avatarUrl` (Zod `.strict()` rejects protected fields like `id`, `role`, `emailVerified`, `mobileVerified`, `joinedAt`).
- Changing `mobile` resets `mobileVerified = false`; changing `email` synchronizes identity email (if supported) and resets `emailVerified = false`; unchanged email/mobile preserve existing verification flags.

### Product Catalog, Categories & Variants
- Public storefront routes strictly filter and validate `status === 'published'` (draft and archived products return `404`).
- `SupabaseCatalogRepository` selects an explicit public column list (`SAFE_PRODUCT_COLUMNS`) excluding `cost_price_inr` and confidential admin/supplier metadata; `toProductDto` projects explicit safe fields only.
- Variant endpoints verify that `variant.productId === product.id` and `variant.active === true`, exposing `stock_qty`, `purchasable` (`active && stock_qty > 0`), and `effective_price_inr` (`price_override_inr ?? price_inr`).
- Filtering supports `collection`, `category`, `size`, `color`, `price_range`, `min_price`, `max_price`, and `q`; sorting is strictly restricted to allowlisted values (`featured | newest | price_asc | price_desc`); pagination is bounded (`page >= 1`, `limit 1..48`).

### Customer Saved Addresses
- Enforces Indian 6-digit PIN codes (`/^[1-9]\d{5}$/`) and E.164 mobile normalization across create and update endpoints, capping addresses at `25` per customer.
- Every query and mutation scopes by `customer_id` derived from `request.customerAuth.customer.id` (`404` on missing or cross-customer IDs).
- Maintains default-address consistency: the first created address defaults to `isDefault: true`, setting `isDefault: true` atomically clears prior defaults, and deleting a default address promotes the next remaining address automatically.
- Supports both `PATCH /api/v1/customer/addresses/:addressId` (`{ isDefault: true }`, matching `CustomerAddressesPage.tsx`) and `PATCH /api/v1/customer/addresses/:addressId/default`.

### Authenticated Shopping Cart
- Never persists or accepts frontend-supplied unit prices, subtotals, or totals (`AddCartItemBodySchema` & `UpdateCartItemQuantityBodySchema` are `.strict()`).
- Prevents duplicate cart entries per `(customer_id, product_id, variant_id)` by merging quantities safely within `MAX_CART_LINE_QUANTITY = 10` and live `variant.stock_qty`.
- Revalidates product `status === 'published'`, `variant.active === true`, live `stock_qty`, and live pricing on **every** `GET /cart`, `POST /cart/items`, `PATCH /cart/items/:itemId`, and `DELETE /cart/items/:itemId`.
- All monetary computations execute in integer paise (`inr * 100`) before producing exact INR totals. Unpurchasable items remain visible with `purchasable: false`, `availabilityStatus`, and `unavailableReason`, while excluded from purchasable `subtotalInr` / `subtotalPaise`.

---

## 3. Security Controls & Verification Coverage

- **Authentication & Cross-Portal Isolation:** Every `/api/v1/customer/*` and `/api/v1/cart*` endpoint requires verified `videya_cust_session` via `requireCustomerAuth` (`videya_admin_session` rejected with `401`).
- **Fail-Closed Dependencies:** Missing Supabase config returns `503 DATABASE_SERVICE_UNCONFIGURED` / `503 AUTH_SERVICE_UNCONFIGURED`; no mock/in-memory fallbacks exist in `src/`.
- **Automated Test Suites (`backend/tests/`):**
  - `tests/customerProfile.test.ts` — unauthenticated & admin-cookie rejection, profile fetch/update, email/mobile verification reset rules, conflict checks, mass-assignment rejection, unsafe avatar URL rejection, cross-customer isolation.
  - `tests/catalog.test.ts` — fail-closed `503`, draft/archived exclusion, `cost_price_inr`/confidential exclusion, search/filter/sort/pagination validation, category counts, inactive & wrong-product variant checks.
  - `tests/customerAddresses.test.ts` — CRUD lifecycle, default promotion/deletion consistency, Indian PIN & mobile validation, mass-assignment rejection, cross-customer isolation (`404`), unconfigured `503`.
  - `tests/cart.test.ts` — add/merge/update/remove/clear, server-side integer paise math, client price-tampering rejection, draft/inactive/mismatch variant blocking, quantity & stock checks, live price/availability/unpublish revalidation, cross-customer cart isolation, unconfigured `503`.

---

## 4. Database Dependencies Reserved for Sadar (`database` branch) & Limitations

1. **Tables, Columns & RLS Migrations Needed on `database`:**
   - `customers` (`avatar_url` column alongside Phase 2 columns)
   - `customer_addresses` (`id, customer_id, full_name, mobile_number, house_flat_number, street_area, landmark, city, state, pin_code, country, address_type, is_default, lat, lng, selected_location_label, created_at, updated_at`)
   - `products`, `product_variants`, `product_images` (matching column lists in `src/modules/catalog/supabaseRepository.ts`, keeping `cost_price_inr` strictly hidden from anon/customer RLS & public queries)
   - `cart_items` (`id, customer_id, product_id, variant_id, quantity, created_at, updated_at` with unique index on `(customer_id, product_id, variant_id)` and RLS isolating rows by authenticated customer)
2. **Remaining Limitations:**
   - Marketing promo endpoints (`GET /api/v1/deals`, `GET /api/v1/drops/upcoming`), guest cart merge on login, and checkout/order/payment workflows are intentionally deferred to later phases.
   - Live Supabase PostgreSQL execution was not tested against a real database instance because Sadar's `database` branch (`0dea171`) currently contains only `.gitkeep` scaffolds.
