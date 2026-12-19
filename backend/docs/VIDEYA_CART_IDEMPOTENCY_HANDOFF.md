# VIDEYA — Cart Mutation Idempotency Handoff (SC10)

**Branch:** `fix/be-cart-mutation-idempotency` (base: `testing` @ `6752ac36dcd3c9ba9fe61c40b78ea93b3325a998`)

**Status:** Backend contract & fail-closed RPC adapter implemented and unit-tested. **Database migration NOT yet deployed (owned by Sadar); Frontend header wiring NOT yet implemented (owned by Vishal).** Do **not** mark durable SC10 resolved in production until Sadar deploys the migration and combined live E2E passes.

---

## 1. Backend Contract (`POST /api/v1/cart/items`)

- **Optional Header:** `Idempotency-Key` (`8–128` chars matching `[A-Za-z0-9._:-]`).
  - Omitted -> backward-compatible legacy behavior.
  - Malformed -> `400 VALIDATION_ERROR`.
  - Valid key when RPC is absent -> fails closed **`503 CART_IDEMPOTENCY_UNAVAILABLE`** (never silently falls back to non-atomic memory).
- **Responses:**
  - First apply -> `201 Created` with updated `CartSummaryDto`.
  - Valid replay (same customer + key + normalized payload hash) -> **`200 OK`** with header `X-Idempotency-Replayed: true` and current `CartSummaryDto` (quantity NOT incremented again).
  - Conflicting payload with same key -> `409 IDEMPOTENCY_KEY_REUSE_CONFLICT`.
  - Concurrent in-flight request with same key -> `409 IDEMPOTENCY_REQUEST_IN_PROGRESS`.

---

## 2. Proposed Database Migration & Atomic RPC for Sadar

```sql
CREATE TABLE IF NOT EXISTS public.cart_mutation_idempotency (
  customer_id text NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  idempotency_key text NOT NULL,
  request_hash text NOT NULL,
  cart_item_id text REFERENCES public.cart_items(id) ON DELETE SET NULL,
  status text NOT NULL CHECK (status IN ('completed', 'in_progress')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (customer_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_cart_mutation_idempotency_expires_at
  ON public.cart_mutation_idempotency (expires_at);

ALTER TABLE public.cart_mutation_idempotency ENABLE ROW LEVEL SECURITY;

-- Service-role only; deny direct anon/authenticated access
CREATE POLICY "cart_mutation_idempotency_service_role_all"
  ON public.cart_mutation_idempotency
  FOR ALL TO service_role
  USING (true) WITH CHECK (true);
```

**Required Atomic RPC Signature (`SECURITY DEFINER`, `service_role` execute only):**
`public.add_cart_item_idempotent(p_customer_id text, p_product_id text, p_variant_id text, p_quantity integer, p_max_quantity integer, p_idempotency_key text, p_request_hash text, p_ttl_seconds integer)`

Must execute inside ONE PostgreSQL transaction with `pg_advisory_xact_lock(hashtext(p_customer_id || '::' || p_idempotency_key))` and return `{ status: 'applied' | 'replayed' | 'conflict' | 'in_progress', replayed: boolean, item: jsonb }`.

---

## 3. Frontend Handoff for Vishal (`apps/customer/src/services/cartSyncService.ts`)

1. Generate a deterministic operation key per guest-to-auth merge item (e.g., `merge-${userId}-${variantId}-${qty}-${nonce}` stored in `localStorage` alongside pending merge state until confirmed `200`/`201`).
2. Send it as the `Idempotency-Key` header on `POST /api/v1/cart/items`.
3. Clear the stored key ONLY after the server responds `200` or `201` (or `409 IDEMPOTENCY_KEY_REUSE_CONFLICT`).
4. On `408`/`5xx`/reload, retry with the **same** `Idempotency-Key` so a late-committing `POST` can never double quantity.
