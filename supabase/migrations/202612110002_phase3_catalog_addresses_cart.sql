-- ==============================================================================
-- VIDEYA — Phase 3 (Stage 2): Catalog, Variants, Images, Addresses & Cart
-- Migration: 202612110002_phase3_catalog_addresses_cart.sql
-- Branch: database (Sadar)
-- Dependencies: 202612110001_phase2_auth_rbac_audit.sql (customers, set_updated_at)
-- Verified against: origin/backend @ ac040237
--   - backend/src/modules/catalog/supabaseRepository.ts
--   - backend/src/modules/admin-catalog/supabaseRepository.ts
--   - backend/src/modules/customer-addresses/supabaseRepository.ts
--   - backend/src/modules/cart/supabaseRepository.ts
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Categories Table
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.categories (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  slug text NOT NULL UNIQUE CHECK (
    slug IN ('tailoring', 'streetwear', 'outerwear', 'trousers', 'knitwear', 'dresses', 'accessories')
  ),
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  image_url text NULL,
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_categories_active_sort
  ON public.categories (active, sort_order ASC);

DROP TRIGGER IF EXISTS trg_categories_set_updated_at ON public.categories;
CREATE TRIGGER trg_categories_set_updated_at
  BEFORE UPDATE ON public.categories
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 2. Products Table
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.products (
  -- Canonical columns queried live by catalog/supabaseRepository.ts
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  slug text NOT NULL UNIQUE,
  sku_prefix text NOT NULL UNIQUE,
  title text NOT NULL,
  subtitle text NOT NULL DEFAULT '',
  fabric_spec text NOT NULL DEFAULT '',
  category text NOT NULL REFERENCES public.categories(slug) ON UPDATE CASCADE ON DELETE RESTRICT,
  collection_tags text[] NOT NULL DEFAULT '{}',
  price_inr integer NOT NULL CHECK (price_inr >= 0),
  compare_at_price_inr integer NULL CHECK (compare_at_price_inr IS NULL OR compare_at_price_inr >= 0),
  badge text NULL,
  is_new_drop boolean NOT NULL DEFAULT false,
  is_featured_deal boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('published', 'draft', 'archived')),
  assets3d jsonb NULL,

  -- Extended Admin & Tax columns (admin-catalog/types.ts, gst/types.ts)
  description text NOT NULL DEFAULT '',
  brand text NOT NULL DEFAULT 'VIDEYA',
  collection text NULL,
  cost_price_inr integer NULL CHECK (cost_price_inr IS NULL OR cost_price_inr >= 0),
  pre_order_enabled boolean NOT NULL DEFAULT false,
  media jsonb NULL,
  specs jsonb NULL,
  hsn_code text NULL,
  gst_rate_percent numeric(5,2) NULL CHECK (
    gst_rate_percent IS NULL OR (gst_rate_percent >= 0 AND gst_rate_percent <= 100)
  ),
  weight_grams integer NULL CHECK (weight_grams IS NULL OR weight_grams >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_products_status_created
  ON public.products (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_products_category_status
  ON public.products (category, status);

CREATE INDEX IF NOT EXISTS idx_products_collection_tags_gin
  ON public.products USING gin (collection_tags);

DROP TRIGGER IF EXISTS trg_products_set_updated_at ON public.products;
CREATE TRIGGER trg_products_set_updated_at
  BEFORE UPDATE ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 3. Product Variants Table
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.product_variants (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  product_id text NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  sku text NOT NULL UNIQUE,
  size text NOT NULL CHECK (size IN ('XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL')),
  color_name text NOT NULL,
  color_hex text NOT NULL,
  stock_qty integer NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
  low_stock_threshold integer NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0),
  price_override_inr integer NULL CHECK (price_override_inr IS NULL OR price_override_inr >= 0),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_product_variants_product_active
  ON public.product_variants (product_id, active);

DROP TRIGGER IF EXISTS trg_product_variants_set_updated_at ON public.product_variants;
CREATE TRIGGER trg_product_variants_set_updated_at
  BEFORE UPDATE ON public.product_variants
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 4. Product Images Table
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.product_images (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  product_id text NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  public_id text NOT NULL,
  url text NULL,
  alt text NOT NULL DEFAULT '',
  is_primary boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  tone text NOT NULL CHECK (tone IN ('navy', 'obsidian', 'ivory', 'slate')),
  silhouette text NOT NULL CHECK (silhouette IN ('coat', 'hoodie', 'jacket', 'trousers', 'knit', 'bag')),
  variant text NOT NULL CHECK (variant IN ('front', 'detail')),
  variant_type text NULL CHECK (
    variant_type IS NULL OR variant_type IN ('front', 'back', 'detail', 'gallery')
  ),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_product_images_product_primary
  ON public.product_images (product_id, is_primary DESC, sort_order ASC);

-- ------------------------------------------------------------------------------
-- 5. Customer Addresses Table
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.customer_addresses (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  customer_id text NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  mobile_number text NOT NULL,
  house_flat_number text NOT NULL,
  street_area text NOT NULL,
  landmark text NULL,
  city text NOT NULL,
  state text NOT NULL,
  pin_code text NOT NULL,
  country text NOT NULL DEFAULT 'India',
  address_type text NOT NULL CHECK (address_type IN ('Home', 'Work', 'Other')),
  is_default boolean NOT NULL DEFAULT false,
  lat double precision NULL,
  lng double precision NULL,
  selected_location_label text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_customer_addresses_one_default
  ON public.customer_addresses (customer_id)
  WHERE is_default = true;

CREATE INDEX IF NOT EXISTS idx_customer_addresses_customer_default_created
  ON public.customer_addresses (customer_id, is_default DESC, created_at DESC);

DROP TRIGGER IF EXISTS trg_customer_addresses_set_updated_at ON public.customer_addresses;
CREATE TRIGGER trg_customer_addresses_set_updated_at
  BEFORE UPDATE ON public.customer_addresses
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 6. Shopping Cart Items Table
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.cart_items (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  customer_id text NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  product_id text NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  variant_id text NOT NULL REFERENCES public.product_variants(id) ON DELETE CASCADE,
  quantity integer NOT NULL CHECK (quantity > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_cart_items_customer_variant UNIQUE (customer_id, variant_id)
);

CREATE INDEX IF NOT EXISTS idx_cart_items_customer_created
  ON public.cart_items (customer_id, created_at ASC);

DROP TRIGGER IF EXISTS trg_cart_items_set_updated_at ON public.cart_items;
CREATE TRIGGER trg_cart_items_set_updated_at
  BEFORE UPDATE ON public.cart_items
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 7. Row Level Security, Column-Level Protection & Role Grants
-- ------------------------------------------------------------------------------

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cart_items ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.categories,
  public.products,
  public.product_variants,
  public.product_images,
  public.customer_addresses,
  public.cart_items
FROM PUBLIC;

DO $$
DECLARE
  v_role text;
BEGIN
  -- 7a. Revoke permissive defaults from anon & authenticated across all 6 tables
  FOREACH v_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = v_role) THEN
      EXECUTE format(
        'REVOKE ALL ON TABLE public.categories, public.products, public.product_variants, public.product_images, public.customer_addresses, public.cart_items FROM %I',
        v_role
      );

      -- Grant read-only SELECT on public catalog tables
      EXECUTE format(
        'GRANT SELECT ON TABLE public.categories, public.product_variants, public.product_images TO %I',
        v_role
      );

      -- Grant column-scoped SELECT on products EXCLUDING confidential cost_price_inr
      EXECUTE format(
        'GRANT SELECT (id, slug, sku_prefix, title, subtitle, fabric_spec, category, collection_tags, price_inr, compare_at_price_inr, badge, is_new_drop, is_featured_deal, status, assets3d, description, brand, collection, pre_order_enabled, media, specs, hsn_code, gst_rate_percent, weight_grams, created_at, updated_at) ON TABLE public.products TO %I',
        v_role
      );
      EXECUTE format('REVOKE SELECT (cost_price_inr) ON TABLE public.products FROM %I', v_role);
    END IF;
  END LOOP;

  -- Defensive column revoke from PUBLIC as well
  REVOKE SELECT (cost_price_inr) ON TABLE public.products FROM PUBLIC;

  -- 7b. Public catalog read policies (anon & authenticated)
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
     AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    DROP POLICY IF EXISTS categories_public_read_active ON public.categories;
    CREATE POLICY categories_public_read_active
      ON public.categories
      FOR SELECT
      TO anon, authenticated
      USING (active = true);

    DROP POLICY IF EXISTS products_public_read_published ON public.products;
    CREATE POLICY products_public_read_published
      ON public.products
      FOR SELECT
      TO anon, authenticated
      USING (status = 'published');

    DROP POLICY IF EXISTS product_variants_public_read_active ON public.product_variants;
    CREATE POLICY product_variants_public_read_active
      ON public.product_variants
      FOR SELECT
      TO anon, authenticated
      USING (
        active = true
        AND EXISTS (
          SELECT 1
            FROM public.products p
           WHERE p.id = product_variants.product_id
             AND p.status = 'published'
        )
      );

    DROP POLICY IF EXISTS product_images_public_read_published ON public.product_images;
    CREATE POLICY product_images_public_read_published
      ON public.product_images
      FOR SELECT
      TO anon, authenticated
      USING (
        EXISTS (
          SELECT 1
            FROM public.products p
           WHERE p.id = product_images.product_id
             AND p.status = 'published'
        )
      );
  END IF;

  -- 7c. Backend service_role full access across all 6 Stage 2 tables
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.categories, public.products, public.product_variants, public.product_images, public.customer_addresses, public.cart_items TO service_role';

    DROP POLICY IF EXISTS categories_service_role_all ON public.categories;
    CREATE POLICY categories_service_role_all
      ON public.categories
      FOR ALL
      TO service_role
      USING (true)
      WITH CHECK (true);

    DROP POLICY IF EXISTS products_service_role_all ON public.products;
    CREATE POLICY products_service_role_all
      ON public.products
      FOR ALL
      TO service_role
      USING (true)
      WITH CHECK (true);

    DROP POLICY IF EXISTS product_variants_service_role_all ON public.product_variants;
    CREATE POLICY product_variants_service_role_all
      ON public.product_variants
      FOR ALL
      TO service_role
      USING (true)
      WITH CHECK (true);

    DROP POLICY IF EXISTS product_images_service_role_all ON public.product_images;
    CREATE POLICY product_images_service_role_all
      ON public.product_images
      FOR ALL
      TO service_role
      USING (true)
      WITH CHECK (true);

    DROP POLICY IF EXISTS customer_addresses_service_role_all ON public.customer_addresses;
    CREATE POLICY customer_addresses_service_role_all
      ON public.customer_addresses
      FOR ALL
      TO service_role
      USING (true)
      WITH CHECK (true);

    DROP POLICY IF EXISTS cart_items_service_role_all ON public.cart_items;
    CREATE POLICY cart_items_service_role_all
      ON public.cart_items
      FOR ALL
      TO service_role
      USING (true)
      WITH CHECK (true);
  END IF;
END
$$;
