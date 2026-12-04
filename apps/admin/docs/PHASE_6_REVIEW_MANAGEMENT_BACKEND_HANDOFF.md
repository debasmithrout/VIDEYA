# VIDEYA — Phase 6 Backend Handoff
## Admin Product Review Management, Moderation & Official Responses

**Phase:** Phase 6 — Admin Product Review Management & Moderation (`/reviews`)  
**Scope:** Admin frontend integration specification for Backend Dev & Database Engineers (`apps/admin/src/types/reviews.ts`, `apps/admin/src/services/reviewsService.ts`, `apps/admin/docs/PHASE_6_REVIEW_MANAGEMENT_BACKEND_HANDOFF.md`).  
**Related Customer Handoff:** `apps/customer/docs/PHASE_5_REVIEWS_BACKEND_HANDOFF.md`.

---

## 1. Security, RBAC & Data Integrity Rules (Mandatory Server Enforcement)

1. **Independent Server RBAC:**
   - Every `/api/v1/admin/reviews*`, `/api/v1/admin/review-reports*`, and `/api/v1/admin/review-insights*` endpoint must validate Admin JWT + active staff account + role permissions server-side. Frontend UI permission gates (`AdminPermission`) are display helpers only.
   - Proposed role mapping:
     - `OWNER`: `reviews:read`, `reviews:moderate`, `reviews:respond`, `reviews:customer_pii`, `reviews:analytics`, `reviews:permissions_manage`.
     - `MANAGER`: `reviews:read`, `reviews:moderate`, `reviews:respond`, `reviews:analytics` (masked email unless elevated).
     - `CONTENT_STAFF`: `reviews:read`, `reviews:moderate`, `reviews:respond`, `reviews:analytics` (masked email).
     - `ORDER_STAFF`: `reviews:read`, `reviews:analytics` (read-only view, no moderation/response/PII).
     - `INVENTORY_STAFF`: Denied by default (`403 Forbidden`).
2. **Verified Purchase Integrity:**
   - Only backend-confirmed `order_items` belonging to `orders.order_status = 'delivered'` (and not cancelled/refunded) may set `verified_purchase = true`.
   - Having an `order_number` or draft order reference must never automatically set `verified_purchase = true`.
3. **Immutable Audit History & Soft Moderation:**
   - Rejecting or hiding a review must NEVER hard-delete rows from `product_reviews`.
   - Every state transition (`approve`, `reject`, `hide`, `restore`, `dismiss_report`, `respond`, `edit_response`, `delete_response`) must append an immutable record in `review_moderation_audit_logs` within the same DB transaction (`actor_id`, `actor_role`, `previous_status`, `next_status`, `reason`, `internal_note`, `created_at`).
4. **Separate Storage for Official Admin Responses:**
   - `VIDEYA OFFICIAL RESPONSE` records live in `product_review_official_responses` referencing `product_reviews(id)`—never stored as synthetic customer review rows.
5. **Report Handling:**
   - Receiving community reports (`report_count > 0`) flags the review (`moderation_status = 'reported'` or open report queue) for investigation; the system must NEVER automatically reject a review solely from report count.
6. **Signed Image Access & Customer PII Protection:**
   - Customer email (`customerEmail`) is omitted or masked (`ab***@domain.com`) for non-privileged roles (`MANAGER`, `CONTENT_STAFF`, `ORDER_STAFF`).
   - Review media URLs returned to Admin must be short-lived read URLs or authorized CDN transforms—never expose Cloudinary API secrets or raw signing keys.

---

## 2. REST API Contracts Required

All responses use standard VIDEYA envelope: `{ "success": boolean, "data": T, "error": { "code": string, "message": string } | null }`.

### 2.1 Dashboard Summary
- `GET /api/v1/admin/reviews/summary`
- **Query Params:** `dateRange` (`all | today | last_7_days | last_30_days`), `productId`, `customerId`, `category`
- **Response (`200 OK`):**
  ```json
  {
    "success": true,
    "data": {
      "totalReviews": 42,
      "publishedReviews": 28,
      "pendingModeration": 6,
      "rejectedReviews": 4,
      "hiddenReviews": 2,
      "reportedReviews": 2,
      "averageProductRating": 4.4,
      "reviewsWithPhotos": 15,
      "trustedVerificationAvailable": true
    },
    "error": null
  }
  ```

### 2.2 Paginated Review Queue
- `GET /api/v1/admin/reviews`
- **Query Params:** `search`, `dateRange`, `productId`, `customerId`, `category`, `rating` (`5..1`), `status` (`pending | published | rejected | hidden | reported`), `reportedOnly`, `withPhotosOnly`, `verifiedOnly`, `sort` (`newest | oldest`), `page`, `limit`
- **Response (`200 OK`):** Returns `{ "reviews": AdminProductReview[], "summary": ReviewDashboardSummary, "pagination": { "page", "limit", "total", "totalPages" } }`.

### 2.3 Single Review Details & Moderation History
- `GET /api/v1/admin/reviews/:reviewId` -> Returns `{ "review": AdminProductReview }`
- `GET /api/v1/admin/reviews/:reviewId/history` -> Returns `{ "history": ReviewModerationHistory[] }` (requires `reviews:moderate`)

### 2.4 Approve & Publish Review
- `POST /api/v1/admin/reviews/:reviewId/approve`
- **RBAC:** `OWNER`, `MANAGER`, `CONTENT_STAFF`
- **Idempotency:** Accepts `Idempotency-Key` header; approving an already `published` review is idempotent or returns current `published` snapshot cleanly.
- **Response:** `{ "review": AdminProductReview, "message": "Review published." }`

### 2.5 Reject Review (Reason Required)
- `POST /api/v1/admin/reviews/:reviewId/reject`
- **Body:** `{ "reason": "Spam | Abusive language | Irrelevant content | Fake or misleading content | Personal information | Policy violation | Other", "internalNote"?: string }`
- **Validation:** Returns `400 BAD_REQUEST` if `reason` is missing/empty.

### 2.6 Hide Published Review (Reason Required)
- `POST /api/v1/admin/reviews/:reviewId/hide`
- **Body:** `{ "reason": string }` (`min 5 chars`)

### 2.7 Restore Hidden Review
- `POST /api/v1/admin/reviews/:reviewId/restore`
- Restores `hidden -> published` and preserves complete prior audit history.

### 2.8 Reported Reviews & Dismissal
- `GET /api/v1/admin/review-reports`
- `POST /api/v1/admin/review-reports/:reportId/dismiss`
- **Body:** `{ "reason": string }`
- Marks report `status = 'dismissed'`; if open report count drops to `0`, returns review to `published`.

### 2.9 Official Admin Response
- `POST /api/v1/admin/reviews/:reviewId/response` -> Body `{ "message": string }` (`10..500 chars`; allowed only for `published` reviews)
- `PATCH /api/v1/admin/reviews/:reviewId/response` -> Body `{ "responseId": string, "message": string }`
- `DELETE /api/v1/admin/reviews/:reviewId/response?responseId=...` -> Soft-deletes response with immutable audit event.

### 2.10 Product Rating Insights
- `GET /api/v1/admin/review-insights`
- **Query Params:** `category`, `productId`, `dateRange`
- **Response:** `{ "insights": ProductReviewInsights[] }` including `trend` array (`trendStatus: 'available' | 'insufficient_data'`). If historical buckets < 2, backend sets `trendStatus = 'insufficient_data'` instead of interpolating empty charts.

---

## 3. Recommended Additional Supabase Tables (Extending Phase 5 Schema)

```sql
CREATE TABLE review_moderation_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id UUID NOT NULL REFERENCES product_reviews(id) ON DELETE CASCADE,
  action TEXT NOT NULL CHECK (
    action IN ('approve','reject','hide','restore','dismiss_report','respond','edit_response','delete_response')
  ),
  previous_status TEXT NOT NULL,
  next_status TEXT NOT NULL,
  actor_id UUID NOT NULL REFERENCES auth.users(id),
  actor_role TEXT NOT NULL,
  reason TEXT,
  internal_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE review_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id UUID NOT NULL REFERENCES product_reviews(id) ON DELETE CASCADE,
  reporter_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  category TEXT NOT NULL,
  reason_detail TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'dismissed', 'actioned')),
  dismiss_reason TEXT,
  resolved_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ
);

CREATE TABLE product_review_official_responses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id UUID NOT NULL UNIQUE REFERENCES product_reviews(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES auth.users(id),
  message VARCHAR(500) NOT NULL CHECK (char_length(btrim(message)) >= 10),
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

---

## 4. Rate Limiting, Retention & Error Handling

- Rate-limit moderation/response mutations per Admin user (`60 requests/min`).
- Reject invalid state transitions with explicit HTTP `409 Conflict` or `422 Unprocessable Entity` and structured `error.code` (`VALIDATION_ERROR`, `INSUFFICIENT_ROLE`, `REVIEW_NOT_FOUND`, `REPORT_ALREADY_RESOLVED`).
- Never auto-retry non-idempotent POST/PATCH calls silently without `Idempotency-Key`; display server error message safely in Admin banner.
