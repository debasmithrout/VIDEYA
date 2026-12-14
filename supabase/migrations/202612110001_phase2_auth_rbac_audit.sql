-- ==============================================================================
-- VIDEYA — Phase 2 (Stage 1): Authentication, Sessions, OTP, RBAC & Audit Logs
-- Migration: 202612110001_phase2_auth_rbac_audit.sql
-- Branch: database (Sadar)
-- Verified against: origin/backend @ ac040237 (backend/src/modules/auth/supabaseRepositories.ts)
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Helper Trigger Functions
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.prevent_admin_activity_logs_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  RAISE EXCEPTION 'public.admin_activity_logs is append-only: % operations are prohibited.', TG_OP
    USING ERRCODE = '42501';
END;
$$;

-- ------------------------------------------------------------------------------
-- 2. Customers Table
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.customers (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  auth_user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  email text NOT NULL UNIQUE,
  mobile text NOT NULL UNIQUE,
  avatar_url text NULL,
  email_verified boolean NOT NULL DEFAULT false,
  mobile_verified boolean NOT NULL DEFAULT false,
  accepted_terms_at timestamptz NOT NULL,
  failed_login_attempts integer NOT NULL DEFAULT 0 CHECK (failed_login_attempts >= 0),
  locked_until timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_customers_email_lower
  ON public.customers (lower(email));

CREATE INDEX IF NOT EXISTS idx_customers_locked_until
  ON public.customers (locked_until)
  WHERE locked_until IS NOT NULL;

DROP TRIGGER IF EXISTS trg_customers_set_updated_at ON public.customers;
CREATE TRIGGER trg_customers_set_updated_at
  BEFORE UPDATE ON public.customers
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 3. Admin Staff & RBAC Roles Table
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.admin_staff (
  id text PRIMARY KEY DEFAULT ('adm-' || gen_random_uuid()::text),
  auth_user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  role text NOT NULL CHECK (
    role IN ('OWNER', 'MANAGER', 'INVENTORY_STAFF', 'ORDER_STAFF', 'CONTENT_STAFF')
  ),
  active boolean NOT NULL DEFAULT true,
  mfa_enabled boolean NOT NULL DEFAULT false,
  failed_login_attempts integer NOT NULL DEFAULT 0 CHECK (failed_login_attempts >= 0),
  locked_until timestamptz NULL,
  last_active_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_admin_staff_email_lower
  ON public.admin_staff (lower(email));

CREATE INDEX IF NOT EXISTS idx_admin_staff_role_active
  ON public.admin_staff (role, active);

DROP TRIGGER IF EXISTS trg_admin_staff_set_updated_at ON public.admin_staff;
CREATE TRIGGER trg_admin_staff_set_updated_at
  BEFORE UPDATE ON public.admin_staff
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 4. User Sessions Table (Isolated Customer & Admin Cookie Sessions)
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.user_sessions (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  principal_type text NOT NULL CHECK (principal_type IN ('customer', 'admin')),
  principal_id text NOT NULL,
  auth_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  token_hash text NOT NULL CONSTRAINT idx_user_sessions_token_hash UNIQUE,
  ip_hash text NULL,
  user_agent_hash text NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_sessions_principal_active
  ON public.user_sessions (principal_type, principal_id, revoked_at);

CREATE INDEX IF NOT EXISTS idx_user_sessions_auth_user_id
  ON public.user_sessions (auth_user_id);

CREATE INDEX IF NOT EXISTS idx_user_sessions_expires_at
  ON public.user_sessions (expires_at)
  WHERE revoked_at IS NULL;

-- ------------------------------------------------------------------------------
-- 5. OTP & Recovery Challenges Table
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.otp_challenges (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  purpose text NOT NULL CHECK (
    purpose IN ('customer_recovery', 'contact_verify', 'admin_recovery', 'staff_invite')
  ),
  identifier_hash text NOT NULL,
  principal_id text NOT NULL,
  code_hash text NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts integer NOT NULL DEFAULT 5 CHECK (max_attempts > 0),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_otp_challenges_lookup
  ON public.otp_challenges (purpose, identifier_hash, consumed_at, created_at DESC);

-- ------------------------------------------------------------------------------
-- 6. Admin Activity Audit Logs (Strict Append-Only)
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.admin_activity_logs (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  admin_id text NOT NULL,
  admin_name text NOT NULL,
  admin_role text NOT NULL CHECK (
    admin_role IN ('OWNER', 'MANAGER', 'INVENTORY_STAFF', 'ORDER_STAFF', 'CONTENT_STAFF')
  ),
  action text NOT NULL,
  resource_type text NOT NULL,
  resource_label text NOT NULL,
  before_value jsonb NULL,
  after_value jsonb NULL,
  metadata_json jsonb NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_activity_logs_created_at
  ON public.admin_activity_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_admin_activity_logs_admin_id_created
  ON public.admin_activity_logs (admin_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_admin_activity_logs_immutable ON public.admin_activity_logs;
CREATE TRIGGER trg_admin_activity_logs_immutable
  BEFORE UPDATE OR DELETE OR TRUNCATE ON public.admin_activity_logs
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.prevent_admin_activity_logs_mutation();

-- ------------------------------------------------------------------------------
-- 7. Row Level Security & Least-Privilege Role Grants
-- ------------------------------------------------------------------------------

ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.otp_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_activity_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.customers,
  public.admin_staff,
  public.user_sessions,
  public.otp_challenges,
  public.admin_activity_logs
FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON TABLE public.customers, public.admin_staff, public.user_sessions, public.otp_challenges, public.admin_activity_logs FROM anon';
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'REVOKE ALL ON TABLE public.customers, public.admin_staff, public.user_sessions, public.otp_challenges, public.admin_activity_logs FROM authenticated';
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.customers, public.admin_staff, public.user_sessions, public.otp_challenges TO service_role';
    EXECUTE 'GRANT SELECT, INSERT ON TABLE public.admin_activity_logs TO service_role';
    EXECUTE 'REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public.admin_activity_logs FROM service_role';

    DROP POLICY IF EXISTS customers_service_role_all ON public.customers;
    CREATE POLICY customers_service_role_all
      ON public.customers
      FOR ALL
      TO service_role
      USING (true)
      WITH CHECK (true);

    DROP POLICY IF EXISTS admin_staff_service_role_all ON public.admin_staff;
    CREATE POLICY admin_staff_service_role_all
      ON public.admin_staff
      FOR ALL
      TO service_role
      USING (true)
      WITH CHECK (true);

    DROP POLICY IF EXISTS user_sessions_service_role_all ON public.user_sessions;
    CREATE POLICY user_sessions_service_role_all
      ON public.user_sessions
      FOR ALL
      TO service_role
      USING (true)
      WITH CHECK (true);

    DROP POLICY IF EXISTS otp_challenges_service_role_all ON public.otp_challenges;
    CREATE POLICY otp_challenges_service_role_all
      ON public.otp_challenges
      FOR ALL
      TO service_role
      USING (true)
      WITH CHECK (true);

    DROP POLICY IF EXISTS admin_activity_logs_service_role_select ON public.admin_activity_logs;
    CREATE POLICY admin_activity_logs_service_role_select
      ON public.admin_activity_logs
      FOR SELECT
      TO service_role
      USING (true);

    DROP POLICY IF EXISTS admin_activity_logs_service_role_insert ON public.admin_activity_logs;
    CREATE POLICY admin_activity_logs_service_role_insert
      ON public.admin_activity_logs
      FOR INSERT
      TO service_role
      WITH CHECK (true);
  END IF;
END
$$;
