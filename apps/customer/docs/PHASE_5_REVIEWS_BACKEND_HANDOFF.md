# VIDEYA — Phase 5 Backend Handoff
## Customer Product Reviews, Ratings & Verified Image Uploads

**Phase:** 5 — Customer Product Reviews & Ratings  
**Target Service:** Backend REST API + PostgreSQL/Supabase (`product_reviews`, `product_review_images`, `product_review_helpful_votes`)  
**Authorized Frontend Implementation:** `apps/customer/src/types/reviews.ts`, `apps/customer/src/services/reviewsService.ts`, `apps/customer/src/components/reviews/`, `apps/customer/src/pages/ProductDetailPage.tsx`, `apps/customer/src/pages/account/CustomerOrdersPage.tsx`, `apps/customer/src/pages/account/CustomerOrderDetailPage.tsx`, `apps/customer/src/pages/account/AccountReviewsPage.tsx`.

---

## 1. Security & Trust Boundaries (Mandatory Backend Enforcement)

1. **Verified Purchase Integrity:**
   - The frontend NEVER sets `verifiedPurchase: true` from client state or user claims.
   - The backend must compute and store `verified_purchase = true` **only** when `order_item_id` belongs to `auth.uid()` AND the parent `order.order_status = 'delivered'` AND the order/item has not been cancelled or fully refunded.
2. **One Review Per Purchased Order Item:**
   - Enforce `UNIQUE (order_item_id)` on `product_reviews` (when `order_item_id IS NOT NULL`) plus `UNIQUE (customer_id, product_id, order_item_id)`.
   - Reject duplicate submissions for an already-reviewed `orderItemId` with HTTP `409 Conflict`.
3. **Order Eligibility Gate:**
   - Disallow review submission if order status is not `'delivered'` (`403 Forbidden` / `422 Unprocessable Entity`).
   - Disallow review submission if order or line item is `'cancelled'`, `'returned'`, or `payment_status = 'refunded'`.
4. **Moderation Before Public Display:**
   - Newly created reviews start in `'Submitted'` or `'Pending Moderation'`.
   - Public `GET /api/v1/products/:productId/reviews` must return ONLY `moderation_status = 'Published'` reviews.
   - Authenticated `GET /api/v1/customer/reviews` returns all statuses owned by `auth.uid()` (`Submitted`, `Pending Moderation`, `Published`, `Rejected`, `Hidden`).
5. **Signed Image Uploads & Abuse Prevention:**
   - Never expose Cloudinary API secrets or unsigned global presets for reviews on the client.
   - Validate MIME (`image/jpeg`, `image/png`, `image/webp`) and byte length (`<= 5 MB`, max `4` files per review) server-side.
   - Rate-limit review creation (`POST /api/v1/customer/reviews`) and image upload-intent endpoints per authenticated user.
   - Sanitize `title` and `comment` HTML/control characters server-side.

---

## 2. REST API Contracts Required

### 2.1 Public Product Reviews List + Summary
`GET /api/v1/products/:productId/reviews`

**Query Parameters:**
- `rating` (optional): `5 | 4 | 3 | 2 | 1`
- `withPhotos` (optional): `'true'`
- `verifiedOnly` (optional): `'true'`
- `sort` (optional): `'most_recent' | 'highest_rated' | 'lowest_rated' | 'most_helpful'`
- `page` (default `1`), `limit` (default `4`, max `20`)

**Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "reviews": [
      {
        "id": "uuid",
        "productId": "prod-vdy-01",
        "productSlug": "imperial-shearling-trench",
        "productTitle": "Imperial Double-Faced Shearling Trench",
        "orderId": "uuid",
        "orderItemId": "uuid",
        "reviewerName": "Aarav K.",
        "rating": 5,
        "fabricRating": 5,
        "qualityRating": 5,
        "fitting": "True to Fit",
        "title": "Heavy architectural drape with effortless warmth",
        "comment": "...",
        "images": [
          {
            "id": "uuid",
            "url": "https://res.cloudinary.com/.../image.webp",
            "alt": "Customer review photo",
            "width": 1200,
            "height": 1500,
            "mimeType": "image/webp"
          }
        ],
        "purchasedSize": "L",
        "purchasedColor": "Glacier Slate",
        "verifiedPurchase": true,
        "moderationStatus": "Published",
        "helpfulCount": 14,
        "helpfulVotesSupported": true,
        "createdAt": "2026-11-12T15:40:00+05:30"
      }
    ],
    "summary": {
      "productId": "prod-vdy-01",
      "averageRating": 4.7,
      "totalReviews": 28,
      "verifiedReviewsCount": 24,
      "withPhotosCount": 9,
      "helpfulVotesSupported": true,
      "distribution": [
        { "rating": 5, "count": 21, "percentage": 75 },
        { "rating": 4, "count": 5, "percentage": 18 },
        { "rating": 3, "count": 2, "percentage": 7 },
        { "rating": 2, "count": 0, "percentage": 0 },
        { "rating": 1, "count": 0, "percentage": 0 }
      ]
    },
    "totalMatching": 28,
    "hasMore": true
  },
  "error": null
}
```

### 2.2 Product Rating Summary Only
`GET /api/v1/products/:productId/reviews/summary`  
Returns `summary` matching the `ReviewRatingBreakdown` object above (`Published` reviews only).

### 2.3 Customer Eligible Order Items (Authenticated)
`GET /api/v1/customer/reviews/eligible-items`  
Returns `order_items` belonging to `auth.uid()` where `order.order_status = 'delivered'`, not cancelled/refunded, and no `product_reviews` row exists for `order_item_id`. Eliminates any need for users to manually type Order IDs.

```json
{
  "success": true,
  "data": {
    "items": [
      {
        "orderId": "uuid",
        "orderNumber": "VDY-2026-2601",
        "orderDate": "2026-11-26T18:10:00+05:30",
        "deliveredAt": "2026-11-29T13:20:00+05:30",
        "orderItemId": "uuid",
        "productId": "prod-vdy-02",
        "productSlug": "glacial-monolith-down-puffer",
        "productTitle": "Glacial Monolith 900-Fill Puffer",
        "productImagePublicId": "videya/runway/look-02-front",
        "size": "L",
        "colorName": "Frost Silver",
        "existingReviewId": null
      }
    ]
  },
  "error": null
}
```

### 2.4 Submit Customer Product Review (Authenticated)
`POST /api/v1/customer/reviews`

**Request Body:**
```json
{
  "productId": "prod-vdy-02",
  "orderId": "uuid",
  "orderItemId": "uuid",
  "rating": 5,
  "fabricRating": 5,
  "qualityRating": 5,
  "fitting": "True to Fit",
  "title": "Featherlight warmth",
  "comment": "Minimum 15 non-whitespace chars up to 1000 chars.",
  "imageCount": 2
}
```

**Response (`201 Created`):**
Returns `{ "review": ProductReview, "message": "Your review was submitted and is queued for moderation before publication." }` with initial `moderationStatus = 'Submitted'`.

### 2.5 Signed Image Upload Intent (Authenticated)
`POST /api/v1/customer/reviews/:reviewId/images/upload-intent`

Validates ownership (`review.customer_id === auth.uid()`), file count (`<= 4`), MIME (`image/jpeg`, `image/png`, `image/webp`), and size (`<= 5242880` bytes), returning short-lived signed Cloudinary upload signatures and persisting confirmed `product_review_images` rows via server verification / webhook.

### 2.6 Customer Review History (Authenticated)
`GET /api/v1/customer/reviews`  
Returns `{ "reviews": CustomerReviewHistoryItem[] }` ordered newest first, across all moderation statuses owned by `auth.uid()`.

### 2.7 Lookup Review by Order Item (Authenticated)
`GET /api/v1/customer/reviews/order-item/:orderItemId`  
Returns `{ "review": CustomerReviewHistoryItem | null }` for `"View Review"` inspection inside My Orders.

---

## 3. Recommended Supabase PostgreSQL Schema

```sql
CREATE TYPE review_moderation_status AS ENUM (
  'Submitted',
  'Pending Moderation',
  'Published',
  'Rejected',
  'Hidden'
);

CREATE TABLE product_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
  order_item_id UUID REFERENCES order_items(id) ON DELETE SET NULL,
  rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  fabric_rating SMALLINT CHECK (fabric_rating BETWEEN 1 AND 5),
  quality_rating SMALLINT CHECK (quality_rating BETWEEN 1 AND 5),
  fitting TEXT CHECK (fitting IN ('Runs Small', 'True to Fit', 'Runs Large')),
  title VARCHAR(100),
  comment TEXT NOT NULL CHECK (char_length(btrim(comment)) BETWEEN 15 AND 1000),
  purchased_size TEXT,
  purchased_color TEXT,
  verified_purchase BOOLEAN NOT NULL DEFAULT false,
  moderation_status review_moderation_status NOT NULL DEFAULT 'Submitted',
  moderation_reason TEXT,
  helpful_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_review_order_item UNIQUE (order_item_id)
);

CREATE INDEX idx_product_reviews_public
  ON product_reviews (product_id, moderation_status, created_at DESC);

CREATE INDEX idx_product_reviews_customer
  ON product_reviews (customer_id, created_at DESC);

CREATE TABLE product_review_images (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id UUID NOT NULL REFERENCES product_reviews(id) ON DELETE CASCADE,
  cloudinary_public_id TEXT NOT NULL,
  secure_url TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 5242880),
  display_order SMALLINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

### RLS Notes
- Public `SELECT` on `product_reviews` allowed ONLY where `moderation_status = 'Published'`.
- Authenticated `SELECT` on `product_reviews` additionally allowed where `customer_id = auth.uid()`.
- Inserts/updates go through validated Backend API (`service_role` or server-enforced RPC) so `verified_purchase`, `moderation_status`, and `order_item_id` cannot be forged client-side.

---

## 4. Admin Review Management Dependency Note (Phase 8 / Future)
Admin moderation actions (`Approve / Publish`, `Reject`, `Hide`, `Admin Reply`) belong in a future Admin phase (`apps/admin/**`) reading the same `product_reviews` table. No Admin files were modified in Phase 5.
