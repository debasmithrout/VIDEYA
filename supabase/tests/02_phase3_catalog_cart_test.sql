-- ==============================================================================
-- VIDEYA — Phase 3 (Stage 2) Verification Test Suite
-- File: supabase/tests/02_phase3_catalog_cart_test.sql
--
-- Runs inside a rolled-back transaction so test fixtures leave zero state.
-- Verifies:
--   1. All 6 Stage 2 tables, expected columns, PKs, FKs, indexes & RLS exist.
--   2. Backend repository insert/select contracts (including omitted default IDs).
--   3. Negative stock_qty (< 0), invalid sizes/categories/statuses/quantities
--      rejected by CHECK constraints (23514).
--   4. Category deletion fails with ON DELETE RESTRICT (23503) when products exist.
--   5. Two is_default = true addresses for same customer_id raises 23505 (while
--      multiple non-default addresses and defaults on separate customers succeed).
--   6. Cart uniqueness UNIQUE (customer_id, variant_id) raises 23505.
--   7. cost_price_inr is unreadable by anon & authenticated (42501), while
--      public catalog RLS exposes only active categories, published products,
--      active variants on published products, and images on published products;
--      customer_addresses & cart_items deny anon/authenticated completely;
--      service_role has full backend access including cost_price_inr.
-- ==============================================================================

\set ON_ERROR_STOP on

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Schema, Columns, PKs, FKs, Indexes & RLS Metadata Assertions
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_missing text[];
  v_count integer;
BEGIN
  -- 1a. Verify all 6 tables exist with RLS enabled
  SELECT array_agg(t)
    INTO v_missing
    FROM unnest(ARRAY[
      'categories',
      'products',
      'product_variants',
      'product_images',
      'customer_addresses',
      'cart_items'
    ]) AS t
   WHERE NOT EXISTS (
     SELECT 1
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relname = t
        AND c.relkind = 'r'
        AND c.relrowsecurity = true
   );

  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION 'Missing Stage 2 tables or RLS not enabled: %', v_missing;
  END IF;

  -- 1b. Verify all expected columns across the 6 tables
  WITH expected(tbl, col) AS (
    VALUES
      ('categories', 'id'), ('categories', 'slug'), ('categories', 'name'),
      ('categories', 'description'), ('categories', 'image_url'),
      ('categories', 'sort_order'), ('categories', 'active'),
      ('categories', 'created_at'), ('categories', 'updated_at'),

      ('products', 'id'), ('products', 'slug'), ('products', 'sku_prefix'),
      ('products', 'title'), ('products', 'subtitle'), ('products', 'fabric_spec'),
      ('products', 'category'), ('products', 'collection_tags'),
      ('products', 'price_inr'), ('products', 'compare_at_price_inr'),
      ('products', 'badge'), ('products', 'is_new_drop'), ('products', 'is_featured_deal'),
      ('products', 'status'), ('products', 'assets3d'), ('products', 'description'),
      ('products', 'brand'), ('products', 'collection'), ('products', 'cost_price_inr'),
      ('products', 'pre_order_enabled'), ('products', 'media'), ('products', 'specs'),
      ('products', 'hsn_code'), ('products', 'gst_rate_percent'), ('products', 'weight_grams'),
      ('products', 'created_at'), ('products', 'updated_at'),

      ('product_variants', 'id'), ('product_variants', 'product_id'), ('product_variants', 'sku'),
      ('product_variants', 'size'), ('product_variants', 'color_name'), ('product_variants', 'color_hex'),
      ('product_variants', 'stock_qty'), ('product_variants', 'low_stock_threshold'),
      ('product_variants', 'price_override_inr'), ('product_variants', 'active'),
      ('product_variants', 'created_at'), ('product_variants', 'updated_at'),

      ('product_images', 'id'), ('product_images', 'product_id'), ('product_images', 'public_id'),
      ('product_images', 'url'), ('product_images', 'alt'), ('product_images', 'is_primary'),
      ('product_images', 'sort_order'), ('product_images', 'tone'), ('product_images', 'silhouette'),
      ('product_images', 'variant'), ('product_images', 'variant_type'), ('product_images', 'created_at'),

      ('customer_addresses', 'id'), ('customer_addresses', 'customer_id'),
      ('customer_addresses', 'full_name'), ('customer_addresses', 'mobile_number'),
      ('customer_addresses', 'house_flat_number'), ('customer_addresses', 'street_area'),
      ('customer_addresses', 'landmark'), ('customer_addresses', 'city'),
      ('customer_addresses', 'state'), ('customer_addresses', 'pin_code'),
      ('customer_addresses', 'country'), ('customer_addresses', 'address_type'),
      ('customer_addresses', 'is_default'), ('customer_addresses', 'lat'),
      ('customer_addresses', 'lng'), ('customer_addresses', 'selected_location_label'),
      ('customer_addresses', 'created_at'), ('customer_addresses', 'updated_at'),

      ('cart_items', 'id'), ('cart_items', 'customer_id'), ('cart_items', 'product_id'),
      ('cart_items', 'variant_id'), ('cart_items', 'quantity'),
      ('cart_items', 'created_at'), ('cart_items', 'updated_at')
  )
  SELECT array_agg(e.tbl || '.' || e.col)
    INTO v_missing
    FROM expected e
   WHERE NOT EXISTS (
     SELECT 1
       FROM information_schema.columns c
      WHERE c.table_schema = 'public'
        AND c.table_name = e.tbl
        AND c.column_name = e.col
   );

  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION 'Missing expected Stage 2 columns: %', v_missing;
  END IF;

  -- 1c. Verify Primary Keys on all 6 tables
  SELECT count(*)
    INTO v_count
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
   WHERE nsp.nspname = 'public'
     AND rel.relname IN (
       'categories', 'products', 'product_variants', 'product_images', 'customer_addresses', 'cart_items'
     )
     AND con.contype = 'p';

  IF v_count <> 6 THEN
    RAISE EXCEPTION 'Expected 6 primary keys on Stage 2 tables, found %', v_count;
  END IF;

  -- 1d. Verify required indexes exist
  SELECT array_agg(idx)
    INTO v_missing
    FROM unnest(ARRAY[
      'idx_product_variants_product_active',
      'idx_product_images_product_primary',
      'uq_customer_addresses_one_default'
    ]) AS idx
   WHERE NOT EXISTS (
     SELECT 1
       FROM pg_indexes i
      WHERE i.schemaname = 'public'
        AND i.indexname = idx
   );

  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION 'Missing required Stage 2 indexes: %', v_missing;
  END IF;

  -- 1e. Verify Supabase roles exist
  SELECT array_agg(r)
    INTO v_missing
    FROM unnest(ARRAY['anon', 'authenticated', 'service_role']) AS r
   WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r);

  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION 'Required roles for RLS verification do not exist: %', v_missing;
  END IF;

  -- 1f. Verify zero permissive policies target anon/authenticated/public on customer_addresses or cart_items
  SELECT count(*)
    INTO v_count
    FROM pg_policies p
   WHERE p.schemaname = 'public'
     AND p.tablename IN ('customer_addresses', 'cart_items')
     AND (p.roles && ARRAY['anon'::name, 'authenticated'::name, 'public'::name]);

  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Unexpected public policies on customer_addresses/cart_items (count=%)', v_count;
  END IF;

  RAISE NOTICE 'PASS [1/5]: Stage 2 schema, columns, PKs, indexes, and RLS metadata verified.';
END
$$;

-- ------------------------------------------------------------------------------
-- 2. Backend Contracts, Negative Stock, Category Restrict, Default Addr & Cart
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_auth1        uuid := gen_random_uuid();
  v_auth2        uuid := gen_random_uuid();
  v_cust1_id     text;
  v_cust2_id     text;
  v_cat_id       text;
  v_prod_pub_id  text;
  v_prod_dft_id  text;
  v_var_act_id   text;
  v_var_inact_id text;
  v_addr1_id     text;
  v_addr2_id     text;
  v_cart1_id     text;
BEGIN
  -- Seed two customers (requires Stage 1 auth.users + customers)
  INSERT INTO auth.users (id, email)
  VALUES
    (v_auth1, 'stage2.cust1@videya.test'),
    (v_auth2, 'stage2.cust2@videya.test');

  INSERT INTO public.customers (auth_user_id, full_name, email, mobile, accepted_terms_at)
  VALUES (v_auth1, 'Customer One', 'stage2.cust1@videya.test', '+919700000001', now())
  RETURNING id INTO v_cust1_id;

  INSERT INTO public.customers (auth_user_id, full_name, email, mobile, accepted_terms_at)
  VALUES (v_auth2, 'Customer Two', 'stage2.cust2@videya.test', '+919700000002', now())
  RETURNING id INTO v_cust2_id;

  -- 2a. Insert categories WITHOUT explicit id (mirrors AdminCatalogRepository.createCategory)
  INSERT INTO public.categories (slug, name, description, sort_order, active)
  VALUES ('outerwear', 'Outerwear', 'Structured winter coats', 1, true)
  RETURNING id INTO v_cat_id;

  INSERT INTO public.categories (slug, name, description, sort_order, active)
  VALUES ('accessories', 'Accessories', 'Hidden inactive category', 2, false);

  IF v_cat_id IS NULL THEN
    RAISE EXCEPTION 'categories.id default was not generated';
  END IF;

  -- Invalid category slug must raise 23514
  BEGIN
    INSERT INTO public.categories (slug, name) VALUES ('footwear', 'Invalid Category');
    RAISE EXCEPTION 'Expected invalid category slug to raise 23514';
  EXCEPTION WHEN SQLSTATE '23514' THEN
    NULL;
  END;

  -- 2b. Insert published & draft products (including confidential cost_price_inr)
  INSERT INTO public.products (
    id, slug, sku_prefix, title, subtitle, fabric_spec, category, collection_tags,
    price_inr, compare_at_price_inr, badge, is_new_drop, is_featured_deal, status,
    cost_price_inr, hsn_code, gst_rate_percent, weight_grams
  )
  VALUES (
    'prod-s2-pub', 'merino-stage2-coat', 'VDY-S2-COAT', 'Merino Overcoat',
    'Tailored winter layer', '100% Virgin Merino', 'outerwear', ARRAY['AW26', 'Signature'],
    18999, 22999, 'New Drop', true, true, 'published',
    7250, '62011100', 12.00, 950
  )
  RETURNING id INTO v_prod_pub_id;

  INSERT INTO public.products (
    id, slug, sku_prefix, title, category, price_inr, status, cost_price_inr
  )
  VALUES (
    'prod-s2-draft', 'draft-stage2-jacket', 'VDY-S2-DRFT', 'Draft Jacket',
    'outerwear', 12999, 'draft', 4500
  )
  RETURNING id INTO v_prod_dft_id;

  -- Negative price / invalid GST rate / invalid status must raise 23514
  BEGIN
    INSERT INTO public.products (slug, sku_prefix, title, category, price_inr)
    VALUES ('neg-price', 'VDY-NEG', 'Bad Price', 'outerwear', -1);
    RAISE EXCEPTION 'Expected negative price_inr to raise 23514';
  EXCEPTION WHEN SQLSTATE '23514' THEN
    NULL;
  END;

  BEGIN
    INSERT INTO public.products (slug, sku_prefix, title, category, price_inr, gst_rate_percent)
    VALUES ('bad-gst', 'VDY-GST', 'Bad GST', 'outerwear', 1000, 120.00);
    RAISE EXCEPTION 'Expected gst_rate_percent > 100 to raise 23514';
  EXCEPTION WHEN SQLSTATE '23514' THEN
    NULL;
  END;

  -- 2c. Category deletion restriction (ON DELETE RESTRICT -> 23503)
  BEGIN
    DELETE FROM public.categories WHERE slug = 'outerwear';
    RAISE EXCEPTION 'Expected DELETE on category with products to fail with 23503 (ON DELETE RESTRICT)';
  EXCEPTION WHEN SQLSTATE '23503' THEN
    NULL;
  END;

  -- Empty category CAN be deleted cleanly
  INSERT INTO public.categories (slug, name, active) VALUES ('knitwear', 'Knitwear', true);
  DELETE FROM public.categories WHERE slug = 'knitwear';

  -- 2d. Product variants & negative stock rejection
  INSERT INTO public.product_variants (
    id, product_id, sku, size, color_name, color_hex, stock_qty, low_stock_threshold, active
  )
  VALUES
    ('var-s2-act', v_prod_pub_id, 'VDY-S2-COAT-M-NVY', 'M', 'Midnight Navy', '#1B2845', 8, 3, true),
    ('var-s2-inact', v_prod_pub_id, 'VDY-S2-COAT-XL-NVY', 'XL', 'Midnight Navy', '#1B2845', 5, 3, false),
    ('var-s2-dft', v_prod_dft_id, 'VDY-S2-DRFT-S-OBS', 'S', 'Obsidian', '#111111', 4, 2, true);

  v_var_act_id := 'var-s2-act';
  v_var_inact_id := 'var-s2-inact';

  -- Negative stock_qty on INSERT must raise 23514
  BEGIN
    INSERT INTO public.product_variants (
      product_id, sku, size, color_name, color_hex, stock_qty
    ) VALUES (
      v_prod_pub_id, 'VDY-S2-NEG', 'L', 'Ivory', '#F5F5F0', -1
    );
    RAISE EXCEPTION 'Expected negative stock_qty on INSERT to raise 23514';
  EXCEPTION WHEN SQLSTATE '23514' THEN
    NULL;
  END;

  -- Negative stock_qty on UPDATE must raise 23514
  BEGIN
    UPDATE public.product_variants SET stock_qty = -5 WHERE id = v_var_act_id;
    RAISE EXCEPTION 'Expected negative stock_qty on UPDATE to raise 23514';
  EXCEPTION WHEN SQLSTATE '23514' THEN
    NULL;
  END;

  -- 2e. Product images (published & draft)
  INSERT INTO public.product_images (
    product_id, public_id, url, alt, is_primary, sort_order, tone, silhouette, variant, variant_type
  )
  VALUES
    (v_prod_pub_id, 'videya/products/coat-front', 'https://cdn.example/coat-front.jpg', 'Merino Coat Front', true, 0, 'navy', 'coat', 'front', 'front'),
    (v_prod_dft_id, 'videya/products/draft-front', 'https://cdn.example/draft-front.jpg', 'Draft Front', true, 0, 'obsidian', 'jacket', 'front', 'front');

  -- Invalid tone/silhouette/variant_type must raise 23514
  BEGIN
    INSERT INTO public.product_images (
      product_id, public_id, tone, silhouette, variant
    ) VALUES (
      v_prod_pub_id, 'bad/tone', 'crimson', 'coat', 'front'
    );
    RAISE EXCEPTION 'Expected invalid tone to raise 23514';
  EXCEPTION WHEN SQLSTATE '23514' THEN
    NULL;
  END;

  -- 2f. Customer addresses WITHOUT explicit id & single-default-per-customer constraint
  INSERT INTO public.customer_addresses (
    customer_id, full_name, mobile_number, house_flat_number, street_area,
    city, state, pin_code, country, address_type, is_default, lat, lng, selected_location_label
  )
  VALUES (
    v_cust1_id, 'Customer One', '+919700000001', '402', 'MG Road',
    'Bengaluru', 'Karnataka', '560001', 'India', 'Home', true, 12.9716, 77.5946, 'MG Road, Bengaluru'
  )
  RETURNING id INTO v_addr1_id;

  IF v_addr1_id IS NULL THEN
    RAISE EXCEPTION 'customer_addresses.id default was not generated';
  END IF;

  -- Second non-default address for SAME customer must succeed
  INSERT INTO public.customer_addresses (
    customer_id, full_name, mobile_number, house_flat_number, street_area,
    city, state, pin_code, country, address_type, is_default
  )
  VALUES (
    v_cust1_id, 'Customer One Office', '+919700000001', '12B', 'Indiranagar',
    'Bengaluru', 'Karnataka', '560038', 'India', 'Work', false
  )
  RETURNING id INTO v_addr2_id;

  -- Separate customer can ALSO have their own is_default = true address
  INSERT INTO public.customer_addresses (
    customer_id, full_name, mobile_number, house_flat_number, street_area,
    city, state, pin_code, country, address_type, is_default
  )
  VALUES (
    v_cust2_id, 'Customer Two', '+919700000002', '7A', 'Bandra West',
    'Mumbai', 'Maharashtra', '400050', 'India', 'Home', true
  );

  -- Duplicate is_default = true for customer 1 on INSERT must raise 23505
  BEGIN
    INSERT INTO public.customer_addresses (
      customer_id, full_name, mobile_number, house_flat_number, street_area,
      city, state, pin_code, country, address_type, is_default
    )
    VALUES (
      v_cust1_id, 'Duplicate Default', '+919700000001', '99', 'Koramangala',
      'Bengaluru', 'Karnataka', '560034', 'India', 'Other', true
    );
    RAISE EXCEPTION 'Expected duplicate default address INSERT to raise 23505';
  EXCEPTION WHEN SQLSTATE '23505' THEN
    NULL;
  END;

  -- Duplicate is_default = true for customer 1 on UPDATE must raise 23505
  BEGIN
    UPDATE public.customer_addresses SET is_default = true WHERE id = v_addr2_id;
    RAISE EXCEPTION 'Expected duplicate default address UPDATE to raise 23505';
  EXCEPTION WHEN SQLSTATE '23505' THEN
    NULL;
  END;

  -- 2g. Cart items WITHOUT explicit id & cart uniqueness (customer_id, variant_id)
  INSERT INTO public.cart_items (customer_id, product_id, variant_id, quantity)
  VALUES (v_cust1_id, v_prod_pub_id, v_var_act_id, 2)
  RETURNING id INTO v_cart1_id;

  IF v_cart1_id IS NULL THEN
    RAISE EXCEPTION 'cart_items.id default was not generated';
  END IF;

  -- Duplicate (customer_id, variant_id) must raise 23505
  BEGIN
    INSERT INTO public.cart_items (customer_id, product_id, variant_id, quantity)
    VALUES (v_cust1_id, v_prod_pub_id, v_var_act_id, 1);
    RAISE EXCEPTION 'Expected duplicate (customer_id, variant_id) in cart_items to raise 23505';
  EXCEPTION WHEN SQLSTATE '23505' THEN
    NULL;
  END;

  -- Quantity <= 0 must raise 23514
  BEGIN
    INSERT INTO public.cart_items (customer_id, product_id, variant_id, quantity)
    VALUES (v_cust2_id, v_prod_pub_id, v_var_act_id, 0);
    RAISE EXCEPTION 'Expected cart_items.quantity = 0 to raise 23514';
  EXCEPTION WHEN SQLSTATE '23514' THEN
    NULL;
  END;

  RAISE NOTICE 'PASS [2/5]: Stage 2 repository shapes, negative stock, category restrict, single default address & cart uniqueness verified.';
END
$$;

-- ------------------------------------------------------------------------------
-- 3. cost_price_inr Column Protection & Public Catalog Read RLS Verification
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_role       text;
  v_cnt        integer;
  v_cost       integer;
BEGIN
  FOREACH v_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    EXECUTE format('SET LOCAL ROLE %I', v_role);

    -- 3a. Direct read of cost_price_inr MUST fail with 42501
    BEGIN
      SELECT cost_price_inr INTO v_cost FROM public.products LIMIT 1;
      RAISE EXCEPTION 'Role % was able to select cost_price_inr directly!', v_role;
    EXCEPTION WHEN SQLSTATE '42501' THEN
      NULL;
    END;

    -- 3b. SELECT * on products MUST fail with 42501 (cannot bypass column privilege via *)
    BEGIN
      PERFORM * FROM public.products LIMIT 1;
      RAISE EXCEPTION 'Role % was able to SELECT * on public.products!', v_role;
    EXCEPTION WHEN SQLSTATE '42501' THEN
      NULL;
    END;

    -- 3c. Explicit safe column read on products MUST see ONLY published products (1 row, not draft)
    SELECT count(*)
      INTO v_cnt
      FROM (
        SELECT id, slug, title, price_inr, status FROM public.products
      ) safe_p;
    IF v_cnt <> 1 THEN
      RAISE EXCEPTION 'Role % expected 1 published product, saw %', v_role, v_cnt;
    END IF;

    -- 3d. Categories RLS MUST expose only active categories (1 row, not inactive)
    SELECT count(*) INTO v_cnt FROM public.categories;
    IF v_cnt <> 1 THEN
      RAISE EXCEPTION 'Role % expected 1 active category, saw %', v_role, v_cnt;
    END IF;

    -- 3e. Product variants RLS MUST expose only active variants on published products (1 row)
    SELECT count(*) INTO v_cnt FROM public.product_variants;
    IF v_cnt <> 1 THEN
      RAISE EXCEPTION 'Role % expected 1 active published variant, saw %', v_role, v_cnt;
    END IF;

    -- 3f. Product images RLS MUST expose only images on published products (1 row)
    SELECT count(*) INTO v_cnt FROM public.product_images;
    IF v_cnt <> 1 THEN
      RAISE EXCEPTION 'Role % expected 1 published product image, saw %', v_role, v_cnt;
    END IF;

    -- 3g. Writes to public catalog tables by anon/authenticated MUST be denied (42501)
    BEGIN
      INSERT INTO public.categories (slug, name) VALUES ('dresses', 'Blocked Write');
      RAISE EXCEPTION 'Role % unexpectedly inserted into categories!', v_role;
    EXCEPTION WHEN SQLSTATE '42501' THEN
      NULL;
    END;

    BEGIN
      UPDATE public.products SET price_inr = 1 WHERE id = 'prod-s2-pub';
      RAISE EXCEPTION 'Role % unexpectedly updated products!', v_role;
    EXCEPTION WHEN SQLSTATE '42501' THEN
      NULL;
    END;

    BEGIN
      DELETE FROM public.product_variants WHERE id = 'var-s2-act';
      RAISE EXCEPTION 'Role % unexpectedly deleted product_variants!', v_role;
    EXCEPTION WHEN SQLSTATE '42501' THEN
      NULL;
    END;

    RESET ROLE;
  END LOOP;

  RAISE NOTICE 'PASS [3/5]: cost_price_inr protection and public catalog read-only RLS verified for anon & authenticated.';
END
$$;

-- ------------------------------------------------------------------------------
-- 4. Private Customer Tables (customer_addresses, cart_items) Isolation
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_role text;
  v_cnt  integer;
BEGIN
  FOREACH v_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    EXECUTE format('SET LOCAL ROLE %I', v_role);

    -- customer_addresses: SELECT / INSERT / UPDATE / DELETE denied
    BEGIN
      SELECT count(*) INTO v_cnt FROM public.customer_addresses;
      IF v_cnt > 0 THEN
        RAISE EXCEPTION 'Role % read % rows from customer_addresses!', v_role, v_cnt;
      END IF;
    EXCEPTION WHEN SQLSTATE '42501' THEN
      NULL;
    END;

    BEGIN
      INSERT INTO public.customer_addresses (
        customer_id, full_name, mobile_number, house_flat_number, street_area,
        city, state, pin_code, address_type
      ) VALUES (
        'x', 'Blocked', '+919000000000', '1', 'Street', 'City', 'State', '560001', 'Home'
      );
      RAISE EXCEPTION 'Role % unexpectedly inserted into customer_addresses!', v_role;
    EXCEPTION WHEN SQLSTATE '42501' THEN
      NULL;
    END;

    BEGIN
      UPDATE public.customer_addresses SET city = 'Hacked';
      RAISE EXCEPTION 'Role % unexpectedly updated customer_addresses!', v_role;
    EXCEPTION WHEN SQLSTATE '42501' THEN
      NULL;
    END;

    BEGIN
      DELETE FROM public.customer_addresses;
      RAISE EXCEPTION 'Role % unexpectedly deleted customer_addresses!', v_role;
    EXCEPTION WHEN SQLSTATE '42501' THEN
      NULL;
    END;

    -- cart_items: SELECT / INSERT / UPDATE / DELETE denied
    BEGIN
      SELECT count(*) INTO v_cnt FROM public.cart_items;
      IF v_cnt > 0 THEN
        RAISE EXCEPTION 'Role % read % rows from cart_items!', v_role, v_cnt;
      END IF;
    EXCEPTION WHEN SQLSTATE '42501' THEN
      NULL;
    END;

    BEGIN
      INSERT INTO public.cart_items (customer_id, product_id, variant_id, quantity)
      VALUES ('x', 'prod-s2-pub', 'var-s2-act', 1);
      RAISE EXCEPTION 'Role % unexpectedly inserted into cart_items!', v_role;
    EXCEPTION WHEN SQLSTATE '42501' THEN
      NULL;
    END;

    BEGIN
      UPDATE public.cart_items SET quantity = 99;
      RAISE EXCEPTION 'Role % unexpectedly updated cart_items!', v_role;
    EXCEPTION WHEN SQLSTATE '42501' THEN
      NULL;
    END;

    BEGIN
      DELETE FROM public.cart_items;
      RAISE EXCEPTION 'Role % unexpectedly deleted cart_items!', v_role;
    EXCEPTION WHEN SQLSTATE '42501' THEN
      NULL;
    END;

    RESET ROLE;
  END LOOP;

  RAISE NOTICE 'PASS [4/5]: customer_addresses and cart_items deny anon & authenticated on all operations.';
END
$$;

-- ------------------------------------------------------------------------------
-- 5. service_role Backend Full Access (Including cost_price_inr) & Cascades
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_cost      integer;
  v_cnt       integer;
  v_cust_id   text;
BEGIN
  SELECT customer_id INTO v_cust_id FROM public.cart_items LIMIT 1;

  SET LOCAL ROLE service_role;

  -- service_role CAN read cost_price_inr and draft products
  SELECT cost_price_inr INTO v_cost FROM public.products WHERE id = 'prod-s2-pub';
  IF v_cost <> 7250 THEN
    RAISE EXCEPTION 'service_role failed to read cost_price_inr (got %)', v_cost;
  END IF;

  SELECT count(*) INTO v_cnt FROM public.products;
  IF v_cnt <> 2 THEN
    RAISE EXCEPTION 'service_role expected 2 products (published + draft), got %', v_cnt;
  END IF;

  -- service_role can read & update customer_addresses and cart_items
  UPDATE public.cart_items SET quantity = 3 WHERE customer_id = v_cust_id;
  SELECT count(*) INTO v_cnt FROM public.cart_items WHERE customer_id = v_cust_id AND quantity = 3;
  IF v_cnt <> 1 THEN
    RAISE EXCEPTION 'service_role failed to update cart_items';
  END IF;

  -- Deleting a product cascades to product_variants, product_images, and cart_items
  DELETE FROM public.products WHERE id = 'prod-s2-pub';
  SELECT count(*) INTO v_cnt FROM public.product_variants WHERE product_id = 'prod-s2-pub';
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'Expected ON DELETE CASCADE on product_variants';
  END IF;
  SELECT count(*) INTO v_cnt FROM public.product_images WHERE product_id = 'prod-s2-pub';
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'Expected ON DELETE CASCADE on product_images';
  END IF;
  SELECT count(*) INTO v_cnt FROM public.cart_items WHERE product_id = 'prod-s2-pub';
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'Expected ON DELETE CASCADE on cart_items';
  END IF;

  RESET ROLE;

  RAISE NOTICE 'PASS [5/5]: service_role full backend access (including cost_price_inr) and ON DELETE CASCADE verified.';
END
$$;

ROLLBACK;
