-- ==============================================================================
-- VIDEYA — Master Database Consolidation Migration (Additive Only)
-- Migration: 202612230011_master_consolidation.sql
-- Branch: feat/db-master-consolidation
-- Dependencies: 202612110001 through 202612110010 (preserved untouched)
--
-- Purpose:
--   1. Outbox 0011: extend outbox_events.event_type CHECK to all 19 backend
--      OutboxEventType values + add enqueue_outbox_event_atomic RPC.
--   2. Atomic Customer Address RPCs: create/update/delete_customer_address_atomic
--      matching backend/src/modules/customer-addresses/supabaseRepository.ts.
--   3. Durable Cart Mutation Idempotency: cart_mutation_idempotency table +
--      add_cart_item_idempotent RPC matching fix/be-cart-mutation-idempotency.
--   4. Atomic Final-OWNER Protection RPCs: set_admin_staff_role_atomic &
--      set_admin_staff_active_atomic using advisory + FOR UPDATE locks.
--   5. Customer Support Persistence & CUSTOMER_SUPPORT role support:
--      extend admin_staff.role / admin_activity_logs.admin_role CHECKs,
--      add support_tickets (matches backend/src/modules/support/supabaseRepository.ts),
--      support_conversations, support_messages, support_callback_queue.
--   6. Deferred Approved Module Persistence:
--      wishlists, notifications, loyalty_accounts, homepage_configs,
--      application_settings (all RLS enabled + forced, service_role only).
--
-- Security & Rollback:
--   - All new tables enforce ENABLE + FORCE ROW LEVEL SECURITY with zero access
--     for PUBLIC/anon/authenticated and explicit least-privilege service_role policies.
--   - All SECURITY DEFINER functions use SET search_path = pg_catalog, public and
--     restrict EXECUTE exclusively to service_role.
--   - Rollback: restore pre-migration pg_dump backup captured prior to application.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Outbox 0011: Extend event_type CHECK to all 19 backend OutboxEventType values
-- ------------------------------------------------------------------------------

DO $$
DECLARE
  v_con record;
BEGIN
  FOR v_con IN
    SELECT c.conname
      FROM pg_catalog.pg_constraint c
      JOIN pg_catalog.pg_class t ON t.oid = c.conrelid
      JOIN pg_catalog.pg_namespace n ON n.oid = t.relnamespace
     WHERE n.nspname = 'public'
       AND t.relname = 'outbox_events'
       AND c.contype = 'c'
       AND (
         pg_catalog.pg_get_constraintdef(c.oid) ILIKE '%event_type%'
         OR pg_catalog.pg_get_constraintdef(c.oid) ILIKE '%aggregate_type%'
       )
  LOOP
    EXECUTE pg_catalog.format('ALTER TABLE public.outbox_events DROP CONSTRAINT %I', v_con.conname);
  END LOOP;
END;
$$;

ALTER TABLE public.outbox_events
  ADD CONSTRAINT chk_outbox_events_aggregate_type_v11 CHECK (
    aggregate_type IN ('order', 'payment', 'customer', 'return', 'shipment', 'admin_alert')
  );

ALTER TABLE public.outbox_events
  ADD CONSTRAINT chk_outbox_events_event_type_v11 CHECK (
    event_type IN (
      'order_confirmed',
      'order_refund_required',
      'duplicate_payment_refund_required',
      'customer_welcome',
      'customer_password_changed',
      'admin_password_changed',
      'account_security_alert',
      'payment_confirmed',
      'order_cancelled',
      'order_packed_shipped',
      'order_out_for_delivery',
      'order_delivered',
      'return_requested',
      'return_decision',
      'return_pickup_update',
      'refund_initiated',
      'refund_completed',
      'admin_new_order_alert',
      'admin_operational_security_alert'
    )
  );

CREATE OR REPLACE FUNCTION public.enqueue_outbox_event_atomic(
  p_aggregate_type text,
  p_aggregate_id text,
  p_event_type text,
  p_dedup_key text,
  p_payload jsonb,
  p_max_attempts integer DEFAULT 5
)
RETURNS TABLE (enqueued boolean, deduplicated boolean, event_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_existing_id uuid;
  v_inserted_id uuid;
BEGIN
  IF p_dedup_key IS NULL OR pg_catalog.btrim(p_dedup_key) = '' THEN
    RAISE EXCEPTION 'outbox_dedup_key_required';
  END IF;

  INSERT INTO public.outbox_events (
    aggregate_type,
    aggregate_id,
    event_type,
    dedup_key,
    payload,
    status,
    attempts,
    max_attempts,
    available_at
  )
  VALUES (
    p_aggregate_type,
    p_aggregate_id,
    p_event_type,
    p_dedup_key,
    COALESCE(p_payload, '{}'::jsonb),
    'pending',
    0,
    GREATEST(1, COALESCE(p_max_attempts, 5)),
    pg_catalog.now()
  )
  ON CONFLICT (dedup_key) DO NOTHING
  RETURNING id INTO v_inserted_id;

  IF v_inserted_id IS NOT NULL THEN
    RETURN QUERY SELECT true, false, v_inserted_id;
    RETURN;
  END IF;

  SELECT id INTO v_existing_id
    FROM public.outbox_events
   WHERE dedup_key = p_dedup_key
   LIMIT 1;

  RETURN QUERY SELECT true, true, v_existing_id;
END;
$$;

-- ------------------------------------------------------------------------------
-- 2. Atomic Customer Address RPCs (per-customer advisory lock)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_customer_address_atomic(
  p_customer_id text,
  p_payload jsonb,
  p_max_addresses integer DEFAULT 25
)
RETURNS public.customer_addresses
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_count integer;
  v_wants_default boolean;
  v_row public.customer_addresses;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('cust_addr:' || p_customer_id));

  SELECT count(*) INTO v_count
    FROM public.customer_addresses
   WHERE customer_id = p_customer_id;

  IF v_count >= GREATEST(1, COALESCE(p_max_addresses, 25)) THEN
    RAISE EXCEPTION 'address_limit_exceeded';
  END IF;

  v_wants_default := COALESCE((p_payload->>'is_default')::boolean, false) OR v_count = 0;

  IF v_wants_default THEN
    UPDATE public.customer_addresses
       SET is_default = false,
           updated_at = pg_catalog.now()
     WHERE customer_id = p_customer_id
       AND is_default = true;
  END IF;

  INSERT INTO public.customer_addresses (
    customer_id,
    full_name,
    mobile_number,
    house_flat_number,
    street_area,
    landmark,
    city,
    state,
    pin_code,
    country,
    address_type,
    is_default,
    lat,
    lng,
    selected_location_label
  )
  VALUES (
    p_customer_id,
    p_payload->>'full_name',
    p_payload->>'mobile_number',
    p_payload->>'house_flat_number',
    p_payload->>'street_area',
    NULLIF(p_payload->>'landmark', ''),
    p_payload->>'city',
    p_payload->>'state',
    p_payload->>'pin_code',
    COALESCE(NULLIF(p_payload->>'country', ''), 'India'),
    p_payload->>'address_type',
    v_wants_default,
    CASE WHEN p_payload ? 'lat' AND p_payload->>'lat' IS NOT NULL THEN (p_payload->>'lat')::double precision ELSE NULL END,
    CASE WHEN p_payload ? 'lng' AND p_payload->>'lng' IS NOT NULL THEN (p_payload->>'lng')::double precision ELSE NULL END,
    NULLIF(p_payload->>'selected_location_label', '')
  )
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_customer_address_atomic(
  p_address_id text,
  p_customer_id text,
  p_patch jsonb
)
RETURNS public.customer_addresses
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_existing public.customer_addresses;
  v_updated public.customer_addresses;
  v_promote_default boolean;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('cust_addr:' || p_customer_id));

  SELECT * INTO v_existing
    FROM public.customer_addresses
   WHERE id = p_address_id
     AND customer_id = p_customer_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  v_promote_default := COALESCE((p_patch->>'is_default')::boolean, false);

  IF v_promote_default THEN
    UPDATE public.customer_addresses
       SET is_default = false,
           updated_at = pg_catalog.now()
     WHERE customer_id = p_customer_id
       AND is_default = true
       AND id <> p_address_id;
  END IF;

  UPDATE public.customer_addresses
     SET full_name = CASE WHEN p_patch ? 'full_name' THEN p_patch->>'full_name' ELSE full_name END,
         mobile_number = CASE WHEN p_patch ? 'mobile_number' THEN p_patch->>'mobile_number' ELSE mobile_number END,
         house_flat_number = CASE WHEN p_patch ? 'house_flat_number' THEN p_patch->>'house_flat_number' ELSE house_flat_number END,
         street_area = CASE WHEN p_patch ? 'street_area' THEN p_patch->>'street_area' ELSE street_area END,
         landmark = CASE WHEN p_patch ? 'landmark' THEN NULLIF(p_patch->>'landmark', '') ELSE landmark END,
         city = CASE WHEN p_patch ? 'city' THEN p_patch->>'city' ELSE city END,
         state = CASE WHEN p_patch ? 'state' THEN p_patch->>'state' ELSE state END,
         pin_code = CASE WHEN p_patch ? 'pin_code' THEN p_patch->>'pin_code' ELSE pin_code END,
         country = CASE WHEN p_patch ? 'country' THEN p_patch->>'country' ELSE country END,
         address_type = CASE WHEN p_patch ? 'address_type' THEN p_patch->>'address_type' ELSE address_type END,
         is_default = CASE WHEN p_patch ? 'is_default' THEN (p_patch->>'is_default')::boolean ELSE is_default END,
         lat = CASE WHEN p_patch ? 'lat' THEN (p_patch->>'lat')::double precision ELSE lat END,
         lng = CASE WHEN p_patch ? 'lng' THEN (p_patch->>'lng')::double precision ELSE lng END,
         selected_location_label = CASE WHEN p_patch ? 'selected_location_label' THEN NULLIF(p_patch->>'selected_location_label', '') ELSE selected_location_label END,
         updated_at = pg_catalog.now()
   WHERE id = p_address_id
     AND customer_id = p_customer_id
  RETURNING * INTO v_updated;

  RETURN v_updated;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_customer_address_atomic(
  p_address_id text,
  p_customer_id text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_was_default boolean;
  v_next_id text;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('cust_addr:' || p_customer_id));

  DELETE FROM public.customer_addresses
   WHERE id = p_address_id
     AND customer_id = p_customer_id
  RETURNING is_default INTO v_was_default;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF v_was_default THEN
    SELECT id INTO v_next_id
      FROM public.customer_addresses
     WHERE customer_id = p_customer_id
     ORDER BY updated_at DESC, created_at DESC
     LIMIT 1;

    IF v_next_id IS NOT NULL THEN
      UPDATE public.customer_addresses
         SET is_default = true,
             updated_at = pg_catalog.now()
       WHERE id = v_next_id;
    END IF;
  END IF;

  RETURN true;
END;
$$;

-- ------------------------------------------------------------------------------
-- 3. Durable Cart Mutation Idempotency
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.cart_mutation_idempotency (
  id text PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid()::text,
  customer_id text NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  idempotency_key text NOT NULL,
  request_hash text NOT NULL,
  status text NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'completed')),
  response_item jsonb NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT uq_cart_mutation_idempotency_customer_key UNIQUE (customer_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_cart_mutation_idempotency_expires_at
  ON public.cart_mutation_idempotency (expires_at);

DROP TRIGGER IF EXISTS trg_cart_mutation_idempotency_set_updated_at ON public.cart_mutation_idempotency;
CREATE TRIGGER trg_cart_mutation_idempotency_set_updated_at
  BEFORE UPDATE ON public.cart_mutation_idempotency
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.add_cart_item_idempotent(
  p_customer_id text,
  p_product_id text,
  p_variant_id text,
  p_quantity integer,
  p_max_quantity integer,
  p_idempotency_key text,
  p_request_hash text,
  p_ttl_seconds integer DEFAULT 86400
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_rec public.cart_mutation_idempotency;
  v_existing_item public.cart_items;
  v_saved_item public.cart_items;
  v_next_qty integer;
  v_expires_at timestamptz;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('cart_idem:' || p_customer_id || ':' || p_idempotency_key)
  );

  SELECT * INTO v_rec
    FROM public.cart_mutation_idempotency
   WHERE customer_id = p_customer_id
     AND idempotency_key = p_idempotency_key
     AND expires_at > pg_catalog.now()
   FOR UPDATE;

  IF FOUND THEN
    IF v_rec.request_hash <> p_request_hash THEN
      RETURN jsonb_build_object('status', 'conflict', 'replayed', false);
    END IF;
    IF v_rec.status = 'completed' AND v_rec.response_item IS NOT NULL THEN
      RETURN jsonb_build_object('status', 'replayed', 'replayed', true, 'item', v_rec.response_item);
    END IF;
    RETURN jsonb_build_object('status', 'in_progress', 'replayed', false);
  END IF;

  v_expires_at := pg_catalog.now() + pg_catalog.make_interval(secs => GREATEST(60, COALESCE(p_ttl_seconds, 86400)));

  INSERT INTO public.cart_mutation_idempotency (
    customer_id, idempotency_key, request_hash, status, expires_at
  )
  VALUES (
    p_customer_id, p_idempotency_key, p_request_hash, 'in_progress', v_expires_at
  )
  ON CONFLICT (customer_id, idempotency_key)
  DO UPDATE SET
    request_hash = EXCLUDED.request_hash,
    status = 'in_progress',
    response_item = NULL,
    expires_at = EXCLUDED.expires_at,
    updated_at = pg_catalog.now();

  SELECT * INTO v_existing_item
    FROM public.cart_items
   WHERE customer_id = p_customer_id
     AND product_id = p_product_id
     AND variant_id = p_variant_id
   FOR UPDATE;

  IF FOUND THEN
    v_next_qty := LEAST(GREATEST(1, v_existing_item.quantity + p_quantity), GREATEST(1, p_max_quantity));
    UPDATE public.cart_items
       SET quantity = v_next_qty,
           updated_at = pg_catalog.now()
     WHERE id = v_existing_item.id
    RETURNING * INTO v_saved_item;
  ELSE
    v_next_qty := LEAST(GREATEST(1, p_quantity), GREATEST(1, p_max_quantity));
    INSERT INTO public.cart_items (customer_id, product_id, variant_id, quantity)
    VALUES (p_customer_id, p_product_id, p_variant_id, v_next_qty)
    RETURNING * INTO v_saved_item;
  END IF;

  UPDATE public.cart_mutation_idempotency
     SET status = 'completed',
         response_item = pg_catalog.to_jsonb(v_saved_item),
         updated_at = pg_catalog.now()
   WHERE customer_id = p_customer_id
     AND idempotency_key = p_idempotency_key;

  RETURN jsonb_build_object(
    'status', 'applied',
    'replayed', false,
    'item', pg_catalog.to_jsonb(v_saved_item)
  );
END;
$$;

-- ------------------------------------------------------------------------------
-- 4. Atomic Final-OWNER Protection RPCs (advisory + FOR UPDATE serialization)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.set_admin_staff_role_atomic(
  p_staff_id text,
  p_role text
)
RETURNS public.admin_staff
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_target public.admin_staff;
  v_other_owners integer;
  v_updated public.admin_staff;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('videya:admin_owner_guard'));

  PERFORM id FROM public.admin_staff WHERE role = 'OWNER' AND active = true FOR UPDATE;

  SELECT * INTO v_target
    FROM public.admin_staff
   WHERE id = p_staff_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF v_target.role = 'OWNER' AND v_target.active = true AND p_role <> 'OWNER' THEN
    SELECT count(*) INTO v_other_owners
      FROM public.admin_staff
     WHERE role = 'OWNER'
       AND active = true
       AND id <> p_staff_id;

    IF v_other_owners = 0 THEN
      RAISE EXCEPTION 'LAST_OWNER_PROTECTED';
    END IF;
  END IF;

  UPDATE public.admin_staff
     SET role = p_role,
         updated_at = pg_catalog.now()
   WHERE id = p_staff_id
  RETURNING * INTO v_updated;

  RETURN v_updated;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_admin_staff_active_atomic(
  p_staff_id text,
  p_active boolean
)
RETURNS public.admin_staff
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_target public.admin_staff;
  v_other_owners integer;
  v_updated public.admin_staff;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('videya:admin_owner_guard'));

  PERFORM id FROM public.admin_staff WHERE role = 'OWNER' AND active = true FOR UPDATE;

  SELECT * INTO v_target
    FROM public.admin_staff
   WHERE id = p_staff_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF v_target.role = 'OWNER' AND v_target.active = true AND p_active = false THEN
    SELECT count(*) INTO v_other_owners
      FROM public.admin_staff
     WHERE role = 'OWNER'
       AND active = true
       AND id <> p_staff_id;

    IF v_other_owners = 0 THEN
      RAISE EXCEPTION 'LAST_OWNER_PROTECTED';
    END IF;
  END IF;

  UPDATE public.admin_staff
     SET active = p_active,
         updated_at = pg_catalog.now()
   WHERE id = p_staff_id
  RETURNING * INTO v_updated;

  RETURN v_updated;
END;
$$;

-- ------------------------------------------------------------------------------
-- 5. CUSTOMER_SUPPORT Role & Support Persistence Tables
-- ------------------------------------------------------------------------------

DO $$
DECLARE
  v_con record;
BEGIN
  FOR v_con IN
    SELECT t.relname, c.conname
      FROM pg_catalog.pg_constraint c
      JOIN pg_catalog.pg_class t ON t.oid = c.conrelid
      JOIN pg_catalog.pg_namespace n ON n.oid = t.relnamespace
     WHERE n.nspname = 'public'
       AND t.relname IN ('admin_staff', 'admin_activity_logs')
       AND c.contype = 'c'
       AND pg_catalog.pg_get_constraintdef(c.oid) ILIKE '%CUSTOMER_SUPPORT%' IS FALSE
       AND pg_catalog.pg_get_constraintdef(c.oid) ILIKE '%INVENTORY_STAFF%'
  LOOP
    EXECUTE pg_catalog.format('ALTER TABLE public.%I DROP CONSTRAINT %I', v_con.relname, v_con.conname);
  END LOOP;
END;
$$;

ALTER TABLE public.admin_staff
  DROP CONSTRAINT IF EXISTS chk_admin_staff_role_v11;
ALTER TABLE public.admin_staff
  ADD CONSTRAINT chk_admin_staff_role_v11 CHECK (
    role IN ('OWNER', 'MANAGER', 'INVENTORY_STAFF', 'ORDER_STAFF', 'CONTENT_STAFF', 'CUSTOMER_SUPPORT')
  );

ALTER TABLE public.admin_activity_logs
  DROP CONSTRAINT IF EXISTS chk_admin_activity_logs_role_v11;
ALTER TABLE public.admin_activity_logs
  ADD CONSTRAINT chk_admin_activity_logs_role_v11 CHECK (
    admin_role IN ('OWNER', 'MANAGER', 'INVENTORY_STAFF', 'ORDER_STAFF', 'CONTENT_STAFF', 'CUSTOMER_SUPPORT')
  );

CREATE TABLE IF NOT EXISTS public.support_tickets (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  ticket_reference text NOT NULL CONSTRAINT uq_support_tickets_reference UNIQUE,
  customer_id text NULL REFERENCES public.customers(id) ON DELETE SET NULL,
  order_id uuid NULL REFERENCES public.orders(id) ON DELETE SET NULL,
  name text NOT NULL,
  email text NOT NULL,
  category text NOT NULL CHECK (
    category IN (
      'order_issue',
      'shipping_delivery',
      'returns_refunds',
      'payment_billing',
      'sizing_product',
      'account_access',
      'general'
    )
  ),
  subject text NOT NULL,
  message text NOT NULL,
  order_number text NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'waiting_customer', 'resolved', 'closed')),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  assigned_staff_id text NULL REFERENCES public.admin_staff(id) ON DELETE SET NULL,
  ack_sent_at timestamptz NULL,
  alert_sent_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE INDEX IF NOT EXISTS idx_support_tickets_customer_created
  ON public.support_tickets (customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_tickets_status_priority
  ON public.support_tickets (status, priority, created_at DESC);

DROP TRIGGER IF EXISTS trg_support_tickets_set_updated_at ON public.support_tickets;
CREATE TRIGGER trg_support_tickets_set_updated_at
  BEFORE UPDATE ON public.support_tickets
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.support_conversations (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  ticket_id uuid NULL REFERENCES public.support_tickets(id) ON DELETE SET NULL,
  customer_id text NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  order_id uuid NULL REFERENCES public.orders(id) ON DELETE SET NULL,
  channel text NOT NULL DEFAULT 'web_chat' CHECK (channel IN ('web_chat', 'email', 'callback')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'escalated_human', 'closed')),
  assigned_staff_id text NULL REFERENCES public.admin_staff(id) ON DELETE SET NULL,
  escalated_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE TABLE IF NOT EXISTS public.support_messages (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.support_conversations(id) ON DELETE CASCADE,
  sender_type text NOT NULL CHECK (sender_type IN ('customer', 'ai_assistant', 'staff', 'system')),
  sender_id text NULL,
  is_internal_note boolean NOT NULL DEFAULT false,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE INDEX IF NOT EXISTS idx_support_messages_conv_created
  ON public.support_messages (conversation_id, created_at ASC);

CREATE TABLE IF NOT EXISTS public.support_callback_queue (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  conversation_id uuid NULL REFERENCES public.support_conversations(id) ON DELETE SET NULL,
  customer_id text NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  order_id uuid NULL REFERENCES public.orders(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'claimed', 'completed', 'cancelled')),
  claimed_by_staff_id text NULL REFERENCES public.admin_staff(id) ON DELETE SET NULL,
  claimed_at timestamptz NULL,
  scheduled_for timestamptz NULL,
  notes text NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE INDEX IF NOT EXISTS idx_support_callback_queue_status_created
  ON public.support_callback_queue (status, created_at ASC);

-- ------------------------------------------------------------------------------
-- 6. Deferred Approved Module Tables
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.wishlists (
  id text PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid()::text,
  customer_id text NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  product_id text NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT uq_wishlists_customer_product UNIQUE (customer_id, product_id)
);

CREATE INDEX IF NOT EXISTS idx_wishlists_customer_created
  ON public.wishlists (customer_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  recipient_type text NOT NULL CHECK (recipient_type IN ('customer', 'admin')),
  recipient_id text NOT NULL,
  event_type text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  dedup_key text NULL CONSTRAINT uq_notifications_dedup_key UNIQUE,
  is_read boolean NOT NULL DEFAULT false,
  read_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient_created
  ON public.notifications (recipient_type, recipient_id, is_read, created_at DESC);

CREATE TABLE IF NOT EXISTS public.loyalty_accounts (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  customer_id text NOT NULL CONSTRAINT uq_loyalty_accounts_customer UNIQUE REFERENCES public.customers(id) ON DELETE CASCADE,
  qualifying_order_count integer NOT NULL DEFAULT 0 CHECK (qualifying_order_count >= 0),
  tier text GENERATED ALWAYS AS (
    CASE
      WHEN qualifying_order_count >= 20 THEN 'VIP'
      WHEN qualifying_order_count >= 10 THEN 'Elite'
      WHEN qualifying_order_count >= 5 THEN 'Loyal'
      ELSE 'Regular'
    END
  ) STORED,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE TABLE IF NOT EXISTS public.homepage_configs (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  version integer NOT NULL CHECK (version >= 1),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  config_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_by_admin_id text NULL REFERENCES public.admin_staff(id) ON DELETE SET NULL,
  published_by_admin_id text NULL REFERENCES public.admin_staff(id) ON DELETE SET NULL,
  published_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT uq_homepage_configs_version UNIQUE (version)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_homepage_configs_one_published
  ON public.homepage_configs (status)
  WHERE status = 'published';

CREATE TABLE IF NOT EXISTS public.application_settings (
  key text PRIMARY KEY,
  value_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_sensitive boolean NOT NULL DEFAULT false,
  description text NULL,
  updated_by_admin_id text NULL REFERENCES public.admin_staff(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

-- ------------------------------------------------------------------------------
-- 7. Row Level Security, Force RLS & Least-Privilege Grants
-- ------------------------------------------------------------------------------

DO $$
DECLARE
  v_tbl text;
  v_tables text[] := ARRAY[
    'cart_mutation_idempotency',
    'support_tickets',
    'support_conversations',
    'support_messages',
    'support_callback_queue',
    'wishlists',
    'notifications',
    'loyalty_accounts',
    'homepage_configs',
    'application_settings'
  ];
BEGIN
  FOREACH v_tbl IN ARRAY v_tables LOOP
    EXECUTE pg_catalog.format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_tbl);
    EXECUTE pg_catalog.format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', v_tbl);
    EXECUTE pg_catalog.format('REVOKE ALL ON TABLE public.%I FROM PUBLIC', v_tbl);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE pg_catalog.format('REVOKE ALL ON TABLE public.%I FROM anon', v_tbl);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      EXECUTE pg_catalog.format('REVOKE ALL ON TABLE public.%I FROM authenticated', v_tbl);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      EXECUTE pg_catalog.format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO service_role', v_tbl);
      EXECUTE pg_catalog.format('DROP POLICY IF EXISTS %I ON public.%I', v_tbl || '_service_role_all', v_tbl);
      EXECUTE pg_catalog.format(
        'CREATE POLICY %I ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true)',
        v_tbl || '_service_role_all',
        v_tbl
      );
    END IF;
  END LOOP;
END;
$$;

-- Restrict EXECUTE on all new RPCs strictly to service_role
REVOKE ALL ON FUNCTION public.enqueue_outbox_event_atomic(text, text, text, text, jsonb, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_customer_address_atomic(text, jsonb, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_customer_address_atomic(text, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delete_customer_address_atomic(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.add_cart_item_idempotent(text, text, text, integer, integer, text, text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_admin_staff_role_atomic(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_admin_staff_active_atomic(text, boolean) FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION public.enqueue_outbox_event_atomic(text, text, text, text, jsonb, integer) TO service_role;
    GRANT EXECUTE ON FUNCTION public.create_customer_address_atomic(text, jsonb, integer) TO service_role;
    GRANT EXECUTE ON FUNCTION public.update_customer_address_atomic(text, text, jsonb) TO service_role;
    GRANT EXECUTE ON FUNCTION public.delete_customer_address_atomic(text, text) TO service_role;
    GRANT EXECUTE ON FUNCTION public.add_cart_item_idempotent(text, text, text, integer, integer, text, text, integer) TO service_role;
    GRANT EXECUTE ON FUNCTION public.set_admin_staff_role_atomic(text, text) TO service_role;
    GRANT EXECUTE ON FUNCTION public.set_admin_staff_active_atomic(text, boolean) TO service_role;
  END IF;
END;
$$;
