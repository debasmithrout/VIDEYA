# VIDEYA — PHASE 2 BACKEND & DATABASE HANDOFF
## Customer Profile, Saved Addresses & My Orders

**Target Owners:** Backend (`backend/*`, `services/python/*`) & Database/Integrations (`supabase/*`, `integrations/*`)  
**Client App:** `apps/customer/` (`customerProfileService.ts`, `customerAddressService.ts`, `customerOrdersService.ts`)  
**Standard Envelope (`docs/API_CONTRACTS.md`):** `{ "success": boolean, "data": T | null, "error": { "code", "message", "details"? } | null }`

---

## 1. Endpoint Verification Status

All endpoints listed below are **PROPOSED / MISSING** in `backend/` and must be deployed before production customer workflows go live:

| Endpoint | HTTP | Purpose |
|---|---|---|
| `/api/v1/customer/profile` | `GET` | Fetch authenticated customer profile |
| `/api/v1/customer/profile` | `PATCH` | Update allowed profile fields (`fullName`, `mobile`, `avatarUrl`) |
| `/api/v1/customer/overview` | `GET` | Aggregated order counts, pending returns, VIP tier, recent purchases |
| `/api/v1/customer/orders` | `GET` | Paginated/filtered list of authenticated customer's orders |
| `/api/v1/customer/orders/:orderId` | `GET` | Full order spec, GST breakdown, shipping address, billing summary |
| `/api/v1/customer/orders/:orderId/tracking` | `GET` | Backend-emitted 7-stage fulfillment timeline + delivery OTP status |
| `/api/v1/customer/addresses` | `GET`, `POST` | List / create saved shipping addresses |
| `/api/v1/customer/addresses/:addressId` | `PATCH`, `DELETE` | Update / remove customer shipping address |
| `/api/v1/customer/reviews` | `GET`, `POST` | List customer reviews / submit review (Phase 5 full moderation) |

---

## 2. Authentication & Ownership Validation Rules

1. **Authenticated Customer Session Required:** Every `/api/v1/customer/*` endpoint MUST validate the verified Customer JWT / `HttpOnly` session cookie and return `401 UNAUTHORIZED` otherwise.
2. **Strict Row-Level Ownership:** Derive `customerId` ONLY from verified server auth claims — never trust URL query params, route params, or body fields for identity.
3. **Cross-Customer Isolation:** Querying another customer's `orderId` or `addressId` MUST return `403 FORBIDDEN` or `404 NOT_FOUND` (no cross-tenant leakage).
4. **Zero Sensitive Exposure:** Never return password hashes, plaintext Delivery OTPs, session secrets, or payment gateway credentials in JSON payloads.

---

## 3. Contract Specifications

### 3.1 Profile & Overview
- **`GET /api/v1/customer/profile`** -> `200 OK`
  ```json
  {
    "success": true,
    "data": {
      "id": "cust_uuid",
      "fullName": "Aarav Sharma",
      "email": "aarav@example.com",
      "mobile": "+919820411290",
      "avatarUrl": null,
      "emailVerified": true,
      "mobileVerified": true,
      "joinedAt": "2026-08-14T10:15:00Z"
    },
    "error": null
  }
  ```
- **`PATCH /api/v1/customer/profile`**
  - Body: `{ "fullName": "Aarav Sharma", "mobile": "+919820411290", "avatarUrl": null }`
  - If mobile changes, backend MUST reset `mobileVerified = false` until OTP re-verified!

### 3.2 Orders & 7-Stage Tracking Timeline
- **`GET /api/v1/customer/orders?status=all|active|delivered|cancelled|returned&q=&sort=newest|oldest`**
- **`GET /api/v1/customer/orders/:orderId`** -> Returns `CustomerOrder` including `shippingAddress`, `billing` breakdown (GST, fees, discounts), `items[]` (including `eligibleForReview`), `deliveryOtpStatus`, and `timeline[]`.
- **`GET /api/v1/customer/orders/:orderId/tracking`**
  - Emits ordered events strictly from backend `order_tracking_events` / Shiprocket webhooks across:
    `order_placed`, `payment_confirmed`, `processing`, `packed`, `shipped`, `out_for_delivery`, `delivered`.
  - **CRITICAL:** Backend MUST NEVER mark an order `delivered` based on elapsed timer; transition to `delivered` strictly after Shiprocket delivery webhook / backend Delivery OTP validation (`deliveryOtpStatus = 'delivery_completed'`).

### 3.3 Delivery OTP Requirements
- Generate time-limited OTP on backend when shipment transitions to `out_for_delivery`.
- Store hashed OTP in `delivery_otp_verifications` with expiry timestamp & attempt counter (max 5 failures).
- Customer APIs expose ONLY `deliveryOtpStatus` (`verification_pending | otp_verified | delivery_completed | unavailable`) + verified timestamp, while secure PIN delivery occurs exclusively via authorized SMS/notification channel.

### 3.4 Saved Addresses (`GET / POST / PATCH / DELETE`)
- **`POST /api/v1/customer/addresses`**
  - Validates `fullName`, Indian mobile, 6-digit Indian PIN code (`/^[1-9]\d{5}$/`), `houseFlatNumber`, `streetArea`, `city`, `state`, `country`, `addressType` (`Home | Work | Other`), optional `mapCoordinates` (`{ lat, lng }`), `isDefault`.
  - Setting `isDefault = true` MUST atomically unset `is_default` on the customer's other addresses in a DB transaction.

### 3.5 Verified Product Review Eligibility (`POST /api/v1/customer/reviews`)
- Server validates:
  1. `orderId` belongs to authenticated customer.
  2. `orderStatus === 'delivered'`.
  3. `productId` exists in `order_items` for that order.
  4. Customer has not already submitted a review for `(orderId, productId)`.
- Rejects unpurchased or non-delivered reviews with `403 REVIEW_NOT_ELIGIBLE`.

---

## 4. Required Database Entities (`supabase/*`)

1. `customers` (`id`, `auth_user_id`, `full_name`, `email`, `mobile`, `avatar_url`, `email_verified`, `mobile_verified`, `created_at`)
2. `customer_addresses` (`id`, `customer_id FK`, `full_name`, `mobile_number`, `house_flat_number`, `street_area`, `landmark`, `city`, `state`, `pin_code`, `country`, `address_type`, `is_default`, `lat`, `lng`, `created_at`)
3. `orders` & `order_items` (`id`, `order_number`, `customer_id FK`, `shipping_address_snapshot JSONB`, billing GST/fee columns, `payment_status`, `order_status`, `delivery_otp_status`, `delivery_otp_verified_at`)
4. `order_tracking_events` (`id`, `order_id FK`, `stage_key`, `status`, `event_timestamp`, `description`, `location_hub`, `source`)
5. `delivery_otp_verifications` (`id`, `order_id FK`, `otp_hash`, `expires_at`, `attempts`, `verified_at`)
6. `product_reviews` (`id`, `order_id FK`, `product_id`, `customer_id FK`, `rating`, `fabric_rating`, `quality_rating`, `fitting`, `comment`, `photo_urls JSONB`, `moderation_status`, `verified_purchase`, `created_at`)

All tables MUST have **Row Level Security (RLS)** restricting customer reads/writes to `customer_id = auth.uid()` (via linked `customers` row).
