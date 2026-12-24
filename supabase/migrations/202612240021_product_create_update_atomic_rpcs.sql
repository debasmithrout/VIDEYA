-- Migration: 202612240021_product_create_update_atomic_rpcs.sql
-- Purpose: Wrap product creation/update + canonical product_images sync inside
-- a single PostgreSQL transaction so metadata and image associations commit or
-- roll back together. Preserves migration 0020 unchanged.

CREATE OR REPLACE FUNCTION public.admin_create_product_with_media_atomic(
  p_product  jsonb,
  p_variants jsonb DEFAULT '[]'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $$
DECLARE
  v_row        public.products%ROWTYPE;
  v_product_id text := COALESCE(NULLIF(p_product->>'id', ''), pg_catalog.gen_random_uuid()::text);
  v_media      jsonb := COALESCE(p_product->'media', '{}'::jsonb);
  v_var        jsonb;
BEGIN
  INSERT INTO public.products (
    id, slug, sku_prefix, title, subtitle, fabric_spec, brand, category,
    collection, collection_tags, price_inr, compare_at_price_inr, cost_price_inr,
    status, pre_order_enabled, media, specs, created_at, updated_at
  )
  VALUES (
    v_product_id,
    p_product->>'slug',
    p_product->>'sku_prefix',
    p_product->>'title',
    COALESCE(p_product->>'subtitle', ''),
    COALESCE(p_product->>'fabric_spec', ''),
    COALESCE(p_product->>'brand', 'VIDEYA'),
    p_product->>'category',
    COALESCE(p_product->>'collection', ''),
    COALESCE(ARRAY(SELECT pg_catalog.jsonb_array_elements_text(COALESCE(p_product->'collection_tags', '[]'::jsonb))), ARRAY[]::text[]),
    (p_product->>'price_inr')::integer,
    NULLIF(p_product->>'compare_at_price_inr', '')::integer,
    NULLIF(p_product->>'cost_price_inr', '')::integer,
    COALESCE(p_product->>'status', 'draft'),
    COALESCE((p_product->>'pre_order_enabled')::boolean, false),
    v_media,
    COALESCE(p_product->'specs', '{}'::jsonb),
    COALESCE((p_product->>'created_at')::timestamptz, pg_catalog.clock_timestamp()),
    COALESCE((p_product->>'updated_at')::timestamptz, pg_catalog.clock_timestamp())
  )
  RETURNING * INTO v_row;

  IF pg_catalog.jsonb_typeof(COALESCE(p_variants, '[]'::jsonb)) = 'array' THEN
    FOR v_var IN SELECT value FROM pg_catalog.jsonb_array_elements(COALESCE(p_variants, '[]'::jsonb))
    LOOP
      INSERT INTO public.product_variants (
        id, product_id, sku, size, color_name, color_hex,
        stock_qty, low_stock_threshold, price_override_inr, active,
        created_at, updated_at
      )
      VALUES (
        COALESCE(NULLIF(v_var->>'id', ''), pg_catalog.gen_random_uuid()::text),
        v_product_id,
        v_var->>'sku',
        v_var->>'size',
        v_var->>'color_name',
        v_var->>'color_hex',
        COALESCE((v_var->>'stock_qty')::integer, 0),
        COALESCE((v_var->>'low_stock_threshold')::integer, 5),
        NULLIF(v_var->>'price_override_inr', '')::integer,
        COALESCE((v_var->>'active')::boolean, true),
        pg_catalog.clock_timestamp(),
        pg_catalog.clock_timestamp()
      );
    END LOOP;
  END IF;

  PERFORM public.admin_sync_product_images_from_media_atomic(v_product_id, v_row.title, v_media);

  SELECT * INTO v_row FROM public.products WHERE id = v_product_id;
  RETURN pg_catalog.to_jsonb(v_row);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_product_with_media_atomic(
  p_product_id text,
  p_updates    jsonb,
  p_sync_media boolean DEFAULT false,
  p_title      text DEFAULT NULL,
  p_media      jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $$
DECLARE
  v_row public.products%ROWTYPE;
BEGIN
  SELECT * INTO v_row FROM public.products WHERE id = p_product_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  UPDATE public.products
     SET slug                 = CASE WHEN p_updates ? 'slug' THEN p_updates->>'slug' ELSE slug END,
         sku_prefix           = CASE WHEN p_updates ? 'sku_prefix' THEN p_updates->>'sku_prefix' ELSE sku_prefix END,
         title                = CASE WHEN p_updates ? 'title' THEN p_updates->>'title' ELSE title END,
         subtitle             = CASE WHEN p_updates ? 'subtitle' THEN p_updates->>'subtitle' ELSE subtitle END,
         brand                = CASE WHEN p_updates ? 'brand' THEN p_updates->>'brand' ELSE brand END,
         category             = CASE WHEN p_updates ? 'category' THEN p_updates->>'category' ELSE category END,
         collection           = CASE WHEN p_updates ? 'collection' THEN p_updates->>'collection' ELSE collection END,
         collection_tags      = CASE WHEN p_updates ? 'collection_tags' THEN COALESCE(ARRAY(SELECT pg_catalog.jsonb_array_elements_text(p_updates->'collection_tags')), ARRAY[]::text[]) ELSE collection_tags END,
         price_inr            = CASE WHEN p_updates ? 'price_inr' THEN (p_updates->>'price_inr')::integer ELSE price_inr END,
         compare_at_price_inr = CASE WHEN p_updates ? 'compare_at_price_inr' THEN NULLIF(p_updates->>'compare_at_price_inr', '')::integer ELSE compare_at_price_inr END,
         cost_price_inr       = CASE WHEN p_updates ? 'cost_price_inr' THEN NULLIF(p_updates->>'cost_price_inr', '')::integer ELSE cost_price_inr END,
         status               = CASE WHEN p_updates ? 'status' THEN p_updates->>'status' ELSE status END,
         pre_order_enabled    = CASE WHEN p_updates ? 'pre_order_enabled' THEN (p_updates->>'pre_order_enabled')::boolean ELSE pre_order_enabled END,
         media                = CASE WHEN p_updates ? 'media' THEN p_updates->'media' ELSE media END,
         specs                = CASE WHEN p_updates ? 'specs' THEN p_updates->'specs' ELSE specs END,
         fabric_spec          = CASE WHEN p_updates ? 'fabric_spec' THEN p_updates->>'fabric_spec' ELSE fabric_spec END,
         updated_at           = pg_catalog.clock_timestamp()
   WHERE id = p_product_id
  RETURNING * INTO v_row;

  IF COALESCE(p_sync_media, false) THEN
    PERFORM public.admin_sync_product_images_from_media_atomic(
      p_product_id,
      COALESCE(p_title, v_row.title),
      COALESCE(p_media, v_row.media)
    );
    SELECT * INTO v_row FROM public.products WHERE id = p_product_id;
  END IF;

  RETURN pg_catalog.to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_create_product_with_media_atomic(jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_create_product_with_media_atomic(jsonb, jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.admin_update_product_with_media_atomic(text, jsonb, boolean, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_product_with_media_atomic(text, jsonb, boolean, text, jsonb) TO service_role;
