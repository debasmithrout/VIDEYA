-- Migration: 202612240020_product_media_atomic_rpcs.sql
-- Purpose: Provide atomic PostgreSQL RPCs for adding product images, switching
-- primary images, and syncing product_images from products.media so any partial
-- failure rolls back cleanly without losing existing valid media records.

CREATE OR REPLACE FUNCTION public._admin_sync_product_media_json_internal(
  p_product_id text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $$
DECLARE
  v_existing_media jsonb;
  v_primary_id     text;
  v_primary_url    text;
  v_back_id        text;
  v_back_url       text;
  v_gallery        jsonb := '[]'::jsonb;
BEGIN
  SELECT COALESCE(media, '{}'::jsonb)
    INTO v_existing_media
    FROM public.products
   WHERE id = p_product_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'product_not_found' USING ERRCODE = 'P0002';
  END IF;

  SELECT id, url
    INTO v_primary_id, v_primary_url
    FROM public.product_images
   WHERE product_id = p_product_id
   ORDER BY is_primary DESC, sort_order ASC, created_at ASC
   LIMIT 1;

  IF v_primary_id IS NOT NULL THEN
    SELECT id, url
      INTO v_back_id, v_back_url
      FROM public.product_images
     WHERE product_id = p_product_id
       AND id <> v_primary_id
     ORDER BY CASE WHEN variant_type = 'back' THEN 0 ELSE 1 END ASC,
              sort_order ASC,
              created_at ASC
     LIMIT 1;

    SELECT COALESCE(pg_catalog.jsonb_agg(url ORDER BY sort_order ASC, created_at ASC), '[]'::jsonb)
      INTO v_gallery
      FROM public.product_images
     WHERE product_id = p_product_id
       AND id <> v_primary_id
       AND (v_back_id IS NULL OR id <> v_back_id);
  END IF;

  UPDATE public.products
     SET media = v_existing_media || pg_catalog.jsonb_build_object(
           'frontImage', COALESCE(v_primary_url, ''),
           'backImage', COALESCE(v_back_url, ''),
           'gallery', v_gallery
         ),
         updated_at = pg_catalog.clock_timestamp()
   WHERE id = p_product_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_add_product_image_atomic(
  p_product_id   text,
  p_image_id     text,
  p_public_id    text,
  p_url          text,
  p_alt          text,
  p_is_primary   boolean,
  p_sort_order   integer,
  p_variant_type text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $$
DECLARE
  v_row public.product_images%ROWTYPE;
BEGIN
  IF p_sort_order IS NULL OR p_sort_order < 0 THEN
    RAISE EXCEPTION 'invalid_sort_order' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.products WHERE id = p_product_id) THEN
    RAISE EXCEPTION 'product_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF COALESCE(p_is_primary, false) THEN
    UPDATE public.product_images
       SET is_primary = false
     WHERE product_id = p_product_id
       AND is_primary = true;
  END IF;

  INSERT INTO public.product_images (
    id, product_id, public_id, url, alt, is_primary, sort_order, variant_type, created_at
  )
  VALUES (
    p_image_id, p_product_id, p_public_id, p_url, p_alt,
    COALESCE(p_is_primary, false), p_sort_order, p_variant_type, pg_catalog.clock_timestamp()
  )
  RETURNING * INTO v_row;

  PERFORM public._admin_sync_product_media_json_internal(p_product_id);

  RETURN pg_catalog.to_jsonb(v_row);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_primary_product_image_atomic(
  p_product_id text,
  p_image_id   text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $$
DECLARE
  v_rows jsonb;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.product_images
     WHERE id = p_image_id AND product_id = p_product_id
  ) THEN
    RAISE EXCEPTION 'product_image_not_found' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.product_images
     SET is_primary = false
   WHERE product_id = p_product_id
     AND is_primary = true;

  UPDATE public.product_images
     SET is_primary = true
   WHERE id = p_image_id
     AND product_id = p_product_id;

  PERFORM public._admin_sync_product_media_json_internal(p_product_id);

  SELECT COALESCE(
           pg_catalog.jsonb_agg(pg_catalog.to_jsonb(pi) ORDER BY pi.sort_order ASC, pi.created_at ASC),
           '[]'::jsonb
         )
    INTO v_rows
    FROM public.product_images pi
   WHERE pi.product_id = p_product_id;

  RETURN v_rows;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_sync_product_images_from_media_atomic(
  p_product_id text,
  p_title      text,
  p_media      jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $$
DECLARE
  v_front    text := NULLIF(pg_catalog.btrim(COALESCE(p_media->>'frontImage', '')), '');
  v_back     text := NULLIF(pg_catalog.btrim(COALESCE(p_media->>'backImage', '')), '');
  v_gallery  jsonb := COALESCE(p_media->'gallery', '[]'::jsonb);
  v_seen     text[] := ARRAY[]::text[];
  v_idx      integer := 0;
  v_url      text;
  v_pub_id   text;
  v_alt      text;
  v_existing jsonb;
  v_result   jsonb;
BEGIN
  PERFORM 1 FROM public.products WHERE id = p_product_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'product_not_found' USING ERRCODE = 'P0002';
  END IF;

  SELECT COALESCE(
           pg_catalog.jsonb_object_agg(
             pi.url,
             pg_catalog.jsonb_build_object('public_id', pi.public_id, 'alt', pi.alt)
           ),
           '{}'::jsonb
         )
    INTO v_existing
    FROM public.product_images pi
   WHERE pi.product_id = p_product_id
     AND pi.url IS NOT NULL;

  DELETE FROM public.product_images WHERE product_id = p_product_id;

  IF v_front IS NOT NULL THEN
    v_pub_id := COALESCE(v_existing->v_front->>'public_id', 'media-' || pg_catalog.left(p_product_id, 8) || '-front-0');
    v_alt := COALESCE(NULLIF(v_existing->v_front->>'alt', ''), p_title || ' front');
    INSERT INTO public.product_images (
      id, product_id, public_id, url, alt, is_primary, sort_order, variant_type, created_at
    ) VALUES (
      pg_catalog.gen_random_uuid()::text, p_product_id, v_pub_id, v_front, v_alt, true, 0, 'front', pg_catalog.clock_timestamp()
    );
    v_seen := array_append(v_seen, v_front);
    v_idx := 1;
  END IF;

  IF v_back IS NOT NULL AND NOT (v_back = ANY(v_seen)) THEN
    v_pub_id := COALESCE(v_existing->v_back->>'public_id', 'media-' || pg_catalog.left(p_product_id, 8) || '-back-' || v_idx);
    v_alt := COALESCE(NULLIF(v_existing->v_back->>'alt', ''), p_title || ' back');
    INSERT INTO public.product_images (
      id, product_id, public_id, url, alt, is_primary, sort_order, variant_type, created_at
    ) VALUES (
      pg_catalog.gen_random_uuid()::text, p_product_id, v_pub_id, v_back, v_alt, (v_idx = 0), v_idx, 'back', pg_catalog.clock_timestamp()
    );
    v_seen := array_append(v_seen, v_back);
    v_idx := v_idx + 1;
  END IF;

  IF pg_catalog.jsonb_typeof(v_gallery) = 'array' THEN
    FOR v_url IN
      SELECT NULLIF(pg_catalog.btrim(val), '')
        FROM pg_catalog.jsonb_array_elements_text(v_gallery) AS val
    LOOP
      IF v_url IS NOT NULL AND NOT (v_url = ANY(v_seen)) THEN
        v_pub_id := COALESCE(v_existing->v_url->>'public_id', 'media-' || pg_catalog.left(p_product_id, 8) || '-gallery-' || v_idx);
        v_alt := COALESCE(NULLIF(v_existing->v_url->>'alt', ''), p_title || ' gallery ' || (v_idx + 1));
        INSERT INTO public.product_images (
          id, product_id, public_id, url, alt, is_primary, sort_order, variant_type, created_at
        ) VALUES (
          pg_catalog.gen_random_uuid()::text, p_product_id, v_pub_id, v_url, v_alt, (v_idx = 0), v_idx, 'gallery', pg_catalog.clock_timestamp()
        );
        v_seen := array_append(v_seen, v_url);
        v_idx := v_idx + 1;
      END IF;
    END LOOP;
  END IF;

  PERFORM public._admin_sync_product_media_json_internal(p_product_id);

  SELECT COALESCE(
           pg_catalog.jsonb_agg(pg_catalog.to_jsonb(pi) ORDER BY pi.sort_order ASC, pi.created_at ASC),
           '[]'::jsonb
         )
    INTO v_result
    FROM public.product_images pi
   WHERE pi.product_id = p_product_id;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public._admin_sync_product_media_json_internal(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._admin_sync_product_media_json_internal(text) TO service_role;

REVOKE ALL ON FUNCTION public.admin_add_product_image_atomic(text, text, text, text, text, boolean, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_add_product_image_atomic(text, text, text, text, text, boolean, integer, text) TO service_role;

REVOKE ALL ON FUNCTION public.admin_set_primary_product_image_atomic(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_primary_product_image_atomic(text, text) TO service_role;

REVOKE ALL ON FUNCTION public.admin_sync_product_images_from_media_atomic(text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_sync_product_images_from_media_atomic(text, text, jsonb) TO service_role;
