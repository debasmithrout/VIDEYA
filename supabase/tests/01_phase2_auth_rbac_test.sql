-- ==============================================================================
-- VIDEYA — Phase 2 (Stage 1) Verification Test Suite
-- File: supabase/tests/01_phase2_auth_rbac_test.sql
--
-- Runs inside a single rolled-back transaction so test fixtures leave zero state.
-- Verifies:
--   1. All 5 tables, expected columns, PKs, FKs, CHECKs, and indexes exist.
--   2. Backend SupabaseRepository insert shapes (including default IDs) succeed.
--   3. Duplicate email/mobile/auth_user_id/token_hash raise SQLSTATE 23505.
--   4. Invalid CHECK enum/numeric values raise SQLSTATE 23514.
--   5. Foreign key cascade & invalid auth_user_id rejection (23503).
--   6. updated_at triggers advance on UPDATE.
--   7. admin_activity_logs blocks UPDATE, DELETE, and TRUNCATE (even on 0 rows
--      and even for service_role / table owner).
--   8. RLS + role privileges deny anon and authenticated on all 5 tables while
--      allowing service_role required backend access.
-- ==============================================================================

\set ON_ERROR_STOP on

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Schema, Column, Constraint, Index, and RLS Metadata Assertions
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_missing text[];
  v_count integer;
BEGIN
  -- 1a. Verify all 5 tables exist with RLS enabled
  SELECT array_agg(t)
    INTO v_missing
    FROM unnest(ARRAY[
      'customers',
      'admin_staff',
      'user_sessions',
      'otp_challenges',
      'admin_activity_logs'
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
    RAISE EXCEPTION 'Missing tables or RLS not enabled: %', v_missing;
  END IF;

  -- 1b. Verify exact columns required by backend/src/modules/auth/supabaseRepositories.ts
  WITH expected(tbl, col) AS (
    VALUES
      ('customers', 'id'), ('customers', 'auth_user_id'), ('customers', 'full_name'),
      ('customers', 'email'), ('customers', 'mobile'), ('customers', 'avatar_url'),
      ('customers', 'email_verified'), ('customers', 'mobile_verified'),
      ('customers', 'accepted_terms_at'), ('customers', 'failed_login_attempts'),
      ('customers', 'locked_until'), ('customers', 'created_at'), ('customers', 'updated_at'),

      ('admin_staff', 'id'), ('admin_staff', 'auth_user_id'), ('admin_staff', 'name'),
      ('admin_staff', 'email'), ('admin_staff', 'role'), ('admin_staff', 'active'),
      ('admin_staff', 'mfa_enabled'), ('admin_staff', 'failed_login_attempts'),
      ('admin_staff', 'locked_until'), ('admin_staff', 'last_active_at'),
      ('admin_staff', 'created_at'), ('admin_staff', 'updated_at'),

      ('user_sessions', 'id'), ('user_sessions', 'principal_type'), ('user_sessions', 'principal_id'),
      ('user_sessions', 'auth_user_id'), ('user_sessions', 'token_hash'), ('user_sessions', 'ip_hash'),
      ('user_sessions', 'user_agent_hash'), ('user_sessions', 'expires_at'),
      ('user_sessions', 'revoked_at'), ('user_sessions', 'created_at'),

      ('otp_challenges', 'id'), ('otp_challenges', 'purpose'), ('otp_challenges', 'identifier_hash'),
      ('otp_challenges', 'principal_id'), ('otp_challenges', 'code_hash'), ('otp_challenges', 'attempts'),
      ('otp_challenges', 'max_attempts'), ('otp_challenges', 'expires_at'),
      ('otp_challenges', 'consumed_at'), ('otp_challenges', 'created_at'),

      ('admin_activity_logs', 'id'), ('admin_activity_logs', 'admin_id'),
      ('admin_activity_logs', 'admin_name'), ('admin_activity_logs', 'admin_role'),
      ('admin_activity_logs', 'action'), ('admin_activity_logs', 'resource_type'),
      ('admin_activity_logs', 'resource_label'), ('admin_activity_logs', 'before_value'),
      ('admin_activity_logs', 'after_value'), ('admin_activity_logs', 'metadata_json'),
      ('admin_activity_logs', 'created_at')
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
    RAISE EXCEPTION 'Missing expected columns: %', v_missing;
  END IF;

  -- 1c. Verify Primary Keys on all 5 tables
  SELECT count(*)
    INTO v_count
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
   WHERE nsp.nspname = 'public'
     AND rel.relname IN ('customers', 'admin_staff', 'user_sessions', 'otp_challenges', 'admin_activity_logs')
     AND con.contype = 'p';

  IF v_count <> 5 THEN
    RAISE EXCEPTION 'Expected 5 primary keys, found %', v_count;
  END IF;

  -- 1d. Verify Foreign Keys to auth.users(id) on customers, admin_staff, user_sessions
  SELECT count(*)
    INTO v_count
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    JOIN pg_class frel ON frel.oid = con.confrelid
    JOIN pg_namespace fnsp ON fnsp.oid = frel.relnamespace
   WHERE nsp.nspname = 'public'
     AND rel.relname IN ('customers', 'admin_staff', 'user_sessions')
     AND con.contype = 'f'
     AND fnsp.nspname = 'auth'
     AND frel.relname = 'users'
     AND con.confdeltype = 'c';

  IF v_count <> 3 THEN
    RAISE EXCEPTION 'Expected 3 ON DELETE CASCADE foreign keys to auth.users, found %', v_count;
  END IF;

  -- 1e. Verify required indexes exist
  SELECT array_agg(idx)
    INTO v_missing
    FROM unnest(ARRAY[
      'idx_user_sessions_token_hash',
      'idx_user_sessions_principal_active',
      'idx_otp_challenges_lookup',
      'idx_admin_activity_logs_created_at'
    ]) AS idx
   WHERE NOT EXISTS (
     SELECT 1
       FROM pg_indexes i
      WHERE i.schemaname = 'public'
        AND i.indexname = idx
   );

  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION 'Missing required indexes: %', v_missing;
  END IF;

  -- 1f. Verify Supabase roles exist for RLS checks
  SELECT array_agg(r)
    INTO v_missing
    FROM unnest(ARRAY['anon', 'authenticated', 'service_role']) AS r
   WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r);

  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION 'Required roles for RLS verification do not exist: %', v_missing;
  END IF;

  -- 1g. Verify zero permissive RLS policies exist for anon or authenticated
  SELECT count(*)
    INTO v_count
    FROM pg_policies p
   WHERE p.schemaname = 'public'
     AND p.tablename IN ('customers', 'admin_staff', 'user_sessions', 'otp_challenges', 'admin_activity_logs')
     AND (p.roles && ARRAY['anon'::name, 'authenticated'::name, 'public'::name]);

  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Unexpected RLS policies targeting anon/authenticated/public (count=%)', v_count;
  END IF;

  RAISE NOTICE 'PASS [1/6]: Schema, columns, PKs, FKs, indexes, and RLS metadata verified.';
END
$$;

-- ------------------------------------------------------------------------------
-- 2. Backend Contract Insert Shapes, Constraints & Cascade Tests
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_cust_auth_id  uuid := gen_random_uuid();
  v_cust2_auth_id uuid := gen_random_uuid();
  v_adm_auth_id   uuid := gen_random_uuid();
  v_adm2_auth_id  uuid := gen_random_uuid();
  v_cust_id       text;
  v_sess_id       text;
  v_otp_id        text;
  v_log_id        text;
  v_old_updated   timestamptz;
  v_new_updated   timestamptz;
  v_remaining     integer;
BEGIN
  -- Seed auth.users fixtures (valid inside this rolled-back test transaction)
  INSERT INTO auth.users (id, email)
  VALUES
    (v_cust_auth_id,  'customer.one@videya.test'),
    (v_cust2_auth_id, 'customer.two@videya.test'),
    (v_adm_auth_id,   'owner.test@videya.test'),
    (v_adm2_auth_id,  'manager.test@videya.test');

  -- 2a. Insert customer WITHOUT explicit id (mirrors SupabaseCustomerRepository.createCustomer)
  INSERT INTO public.customers (
    auth_user_id, full_name, email, mobile,
    email_verified, mobile_verified, accepted_terms_at,
    failed_login_attempts, locked_until
  )
  VALUES (
    v_cust_auth_id, 'Aarav Sharma', 'customer.one@videya.test', '+919876543210',
    false, false, now(),
    0, NULL
  )
  RETURNING id, updated_at INTO v_cust_id, v_old_updated;

  IF v_cust_id IS NULL OR char_length(v_cust_id) = 0 THEN
    RAISE EXCEPTION 'customers.id default was not generated';
  END IF;

  -- Verify updated_at trigger advances on UPDATE even when prior updated_at was older
  UPDATE public.customers
     SET full_name = 'Aarav Sharma Updated'
   WHERE id = v_cust_id
  RETURNING updated_at INTO v_new_updated;

  -- Backdate via explicit clock check: also verify trigger overrides stale updated_at
  IF v_new_updated < v_old_updated THEN
    RAISE EXCEPTION 'customers updated_at regressed (% < %)', v_new_updated, v_old_updated;
  END IF;

  UPDATE public.customers
     SET updated_at = v_old_updated - interval '5 minutes'
   WHERE id = v_cust_id
  RETURNING updated_at INTO v_new_updated;

  IF v_new_updated <= v_old_updated - interval '5 minutes' THEN
    RAISE EXCEPTION 'customers updated_at trigger did not override stale timestamp (%)', v_new_updated;
  END IF;

  -- 2b. Duplicate customers.email (exact and case-insensitive) must raise 23505
  BEGIN
    INSERT INTO public.customers (
      auth_user_id, full_name, email, mobile, accepted_terms_at
    ) VALUES (
      v_cust2_auth_id, 'Dup Email', 'customer.one@videya.test', '+919876543211', now()
    );
    RAISE EXCEPTION 'Expected duplicate customers.email to raise 23505';
  EXCEPTION WHEN SQLSTATE '23505' THEN
    NULL;
  END;

  BEGIN
    INSERT INTO public.customers (
      auth_user_id, full_name, email, mobile, accepted_terms_at
    ) VALUES (
      v_cust2_auth_id, 'Dup Email Case', 'CUSTOMER.ONE@VIDEYA.TEST', '+919876543211', now()
    );
    RAISE EXCEPTION 'Expected case-insensitive duplicate customers.email to raise 23505';
  EXCEPTION WHEN SQLSTATE '23505' THEN
    NULL;
  END;

  -- 2c. Duplicate customers.mobile must raise 23505
  BEGIN
    INSERT INTO public.customers (
      auth_user_id, full_name, email, mobile, accepted_terms_at
    ) VALUES (
      v_cust2_auth_id, 'Dup Mobile', 'customer.two@videya.test', '+919876543210', now()
    );
    RAISE EXCEPTION 'Expected duplicate customers.mobile to raise 23505';
  EXCEPTION WHEN SQLSTATE '23505' THEN
    NULL;
  END;

  -- 2d. Negative failed_login_attempts on customers must raise 23514
  BEGIN
    UPDATE public.customers SET failed_login_attempts = -1 WHERE id = v_cust_id;
    RAISE EXCEPTION 'Expected negative customers.failed_login_attempts to raise 23514';
  EXCEPTION WHEN SQLSTATE '23514' THEN
    NULL;
  END;

  -- 2e. Insert admin_staff (mirrors SupabaseAdminStaffRepository.createStaff)
  INSERT INTO public.admin_staff (
    id, auth_user_id, name, email, role, active, mfa_enabled, failed_login_attempts, locked_until
  )
  VALUES (
    'adm-own-test01', v_adm_auth_id, 'Aarav Mehta', 'owner.test@videya.test', 'OWNER', true, false, 0, NULL
  );

  -- Duplicate admin_staff.email must raise 23505
  BEGIN
    INSERT INTO public.admin_staff (
      id, auth_user_id, name, email, role
    ) VALUES (
      'adm-mgr-test02', v_adm2_auth_id, 'Dup Staff', 'OWNER.TEST@VIDEYA.TEST', 'MANAGER'
    );
    RAISE EXCEPTION 'Expected duplicate admin_staff.email to raise 23505';
  EXCEPTION WHEN SQLSTATE '23505' THEN
    NULL;
  END;

  -- Invalid admin_staff.role ('SUPERADMIN') must raise 23514
  BEGIN
    INSERT INTO public.admin_staff (
      id, auth_user_id, name, email, role
    ) VALUES (
      'adm-bad-role', v_adm2_auth_id, 'Bad Role', 'badrole@videya.test', 'SUPERADMIN'
    );
    RAISE EXCEPTION 'Expected invalid admin_staff.role SUPERADMIN to raise 23514';
  EXCEPTION WHEN SQLSTATE '23514' THEN
    NULL;
  END;

  -- 2f. Insert user_sessions WITHOUT explicit id (mirrors SupabaseSessionRepository.createSession)
  INSERT INTO public.user_sessions (
    principal_type, principal_id, auth_user_id, token_hash, ip_hash, user_agent_hash, expires_at, revoked_at
  )
  VALUES (
    'customer', v_cust_id, v_cust_auth_id, 'hash-token-001', 'ip-hash', 'ua-hash', now() + interval '7 days', NULL
  )
  RETURNING id INTO v_sess_id;

  IF v_sess_id IS NULL THEN
    RAISE EXCEPTION 'user_sessions.id default was not generated';
  END IF;

  -- Invalid user_sessions.principal_type must raise 23514
  BEGIN
    INSERT INTO public.user_sessions (
      principal_type, principal_id, auth_user_id, token_hash, expires_at
    ) VALUES (
      'guest', v_cust_id, v_cust_auth_id, 'hash-token-002', now() + interval '1 day'
    );
    RAISE EXCEPTION 'Expected invalid user_sessions.principal_type to raise 23514';
  EXCEPTION WHEN SQLSTATE '23514' THEN
    NULL;
  END;

  -- Duplicate token_hash must raise 23505
  BEGIN
    INSERT INTO public.user_sessions (
      principal_type, principal_id, auth_user_id, token_hash, expires_at
    ) VALUES (
      'customer', v_cust_id, v_cust_auth_id, 'hash-token-001', now() + interval '1 day'
    );
    RAISE EXCEPTION 'Expected duplicate user_sessions.token_hash to raise 23505';
  EXCEPTION WHEN SQLSTATE '23505' THEN
    NULL;
  END;

  -- 2g. Insert otp_challenges WITHOUT explicit id (mirrors SupabaseOtpChallengeRepository.createChallenge)
  INSERT INTO public.otp_challenges (
    purpose, identifier_hash, principal_id, code_hash, attempts, max_attempts, expires_at, consumed_at
  )
  VALUES (
    'customer_recovery', 'ident-hash-1', v_cust_id, 'code-hash-1', 0, 5, now() + interval '15 minutes', NULL
  )
  RETURNING id INTO v_otp_id;

  IF v_otp_id IS NULL THEN
    RAISE EXCEPTION 'otp_challenges.id default was not generated';
  END IF;

  -- Invalid otp_challenges.purpose & max_attempts <= 0 must raise 23514
  BEGIN
    INSERT INTO public.otp_challenges (
      purpose, identifier_hash, principal_id, code_hash, max_attempts, expires_at
    ) VALUES (
      'invalid_purpose', 'ident-hash-2', v_cust_id, 'code-hash-2', 5, now() + interval '15 minutes'
    );
    RAISE EXCEPTION 'Expected invalid otp_challenges.purpose to raise 23514';
  EXCEPTION WHEN SQLSTATE '23514' THEN
    NULL;
  END;

  BEGIN
    INSERT INTO public.otp_challenges (
      purpose, identifier_hash, principal_id, code_hash, max_attempts, expires_at
    ) VALUES (
      'contact_verify', 'ident-hash-2', v_cust_id, 'code-hash-2', 0, now() + interval '15 minutes'
    );
    RAISE EXCEPTION 'Expected otp_challenges.max_attempts = 0 to raise 23514';
  EXCEPTION WHEN SQLSTATE '23514' THEN
    NULL;
  END;

  -- 2h. Insert admin_activity_logs WITHOUT explicit id (mirrors SupabaseAdminAuditLogRepository.appendLog)
  INSERT INTO public.admin_activity_logs (
    admin_id, admin_name, admin_role, action, resource_type, resource_label,
    before_value, after_value, metadata_json
  )
  VALUES (
    'adm-own-test01', 'Aarav Mehta', 'OWNER', 'LOGIN_SUCCESS', 'admin_session', 'adm-own-test01',
    NULL, jsonb_build_object('active', true), jsonb_build_object('test', true)
  )
  RETURNING id INTO v_log_id;

  IF v_log_id IS NULL THEN
    RAISE EXCEPTION 'admin_activity_logs.id default was not generated';
  END IF;

  -- Invalid admin_activity_logs.admin_role must raise 23514
  BEGIN
    INSERT INTO public.admin_activity_logs (
      admin_id, admin_name, admin_role, action, resource_type, resource_label
    ) VALUES (
      'adm-bad', 'Bad Admin', 'SUPERADMIN', 'LOGIN_SUCCESS', 'admin_session', 'adm-bad'
    );
    RAISE EXCEPTION 'Expected invalid admin_activity_logs.admin_role to raise 23514';
  EXCEPTION WHEN SQLSTATE '23514' THEN
    NULL;
  END;

  -- 2i. Foreign key violation (23503) & ON DELETE CASCADE check
  BEGIN
    INSERT INTO public.customers (
      auth_user_id, full_name, email, mobile, accepted_terms_at
    ) VALUES (
      gen_random_uuid(), 'Orphan', 'orphan@videya.test', '+919999999999', now()
    );
    RAISE EXCEPTION 'Expected FK violation 23503 on missing auth.users';
  EXCEPTION WHEN SQLSTATE '23503' THEN
    NULL;
  END;

  DELETE FROM auth.users WHERE id = v_cust_auth_id;
  SELECT count(*) INTO v_remaining FROM public.customers WHERE id = v_cust_id;
  IF v_remaining <> 0 THEN
    RAISE EXCEPTION 'Expected ON DELETE CASCADE to remove customer row';
  END IF;
  SELECT count(*) INTO v_remaining FROM public.user_sessions WHERE id = v_sess_id;
  IF v_remaining <> 0 THEN
    RAISE EXCEPTION 'Expected ON DELETE CASCADE to remove user_sessions row';
  END IF;

  RAISE NOTICE 'PASS [2/6]: Backend insert contracts, UNIQUE (23505), CHECK (23514), FK (23503) & cascades verified.';
END
$$;

-- ------------------------------------------------------------------------------
-- 3. Audit Log Append-Only Immutability Verification
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  -- Attempt UPDATE on populated row -> must fail with 42501
  BEGIN
    UPDATE public.admin_activity_logs SET action = 'TAMPERED';
    RAISE EXCEPTION 'UPDATE on admin_activity_logs succeeded unexpectedly!';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    NULL;
  END;

  -- Attempt UPDATE on 0 matching rows -> must STILL fail (statement-level trigger)
  BEGIN
    UPDATE public.admin_activity_logs SET action = 'TAMPERED' WHERE id = 'nonexistent-id';
    RAISE EXCEPTION '0-row UPDATE on admin_activity_logs succeeded unexpectedly!';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    NULL;
  END;

  -- Attempt DELETE on admin_activity_logs -> must fail with 42501
  BEGIN
    DELETE FROM public.admin_activity_logs;
    RAISE EXCEPTION 'DELETE on admin_activity_logs succeeded unexpectedly!';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    NULL;
  END;

  -- Attempt TRUNCATE on admin_activity_logs -> must fail with 42501
  BEGIN
    TRUNCATE TABLE public.admin_activity_logs;
    RAISE EXCEPTION 'TRUNCATE on admin_activity_logs succeeded unexpectedly!';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    NULL;
  END;

  RAISE NOTICE 'PASS [3/6]: admin_activity_logs append-only immutability (UPDATE/DELETE/TRUNCATE blocked) verified.';
END
$$;

-- ------------------------------------------------------------------------------
-- 4. RLS & Role Access Verification: anon & authenticated DENIED on all 5 tables
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_role text;
  v_tbl  text;
  v_cnt  integer;
BEGIN
  FOREACH v_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    EXECUTE format('SET LOCAL ROLE %I', v_role);

    FOREACH v_tbl IN ARRAY ARRAY[
      'customers',
      'admin_staff',
      'user_sessions',
      'otp_challenges',
      'admin_activity_logs'
    ] LOOP
      -- SELECT must either return 0 rows or raise insufficient_privilege (42501)
      BEGIN
        EXECUTE format('SELECT count(*) FROM public.%I', v_tbl) INTO v_cnt;
        IF v_cnt > 0 THEN
          RAISE EXCEPTION 'Role % was able to read % rows from public.%!', v_role, v_cnt, v_tbl;
        END IF;
      EXCEPTION WHEN SQLSTATE '42501' THEN
        NULL;
      END;

      -- INSERT must be rejected (42501)
      BEGIN
        IF v_tbl = 'customers' THEN
          INSERT INTO public.customers (auth_user_id, full_name, email, mobile, accepted_terms_at)
          VALUES (gen_random_uuid(), 'Blocked', 'blocked@videya.test', '+919000000001', now());
        ELSIF v_tbl = 'admin_staff' THEN
          INSERT INTO public.admin_staff (id, auth_user_id, name, email, role)
          VALUES ('adm-blocked', gen_random_uuid(), 'Blocked', 'blocked-adm@videya.test', 'OWNER');
        ELSIF v_tbl = 'user_sessions' THEN
          INSERT INTO public.user_sessions (principal_type, principal_id, auth_user_id, token_hash, expires_at)
          VALUES ('customer', 'x', gen_random_uuid(), 'blocked-hash', now() + interval '1 hour');
        ELSIF v_tbl = 'otp_challenges' THEN
          INSERT INTO public.otp_challenges (purpose, identifier_hash, principal_id, code_hash, expires_at)
          VALUES ('contact_verify', 'ih', 'pid', 'ch', now() + interval '10 minutes');
        ELSIF v_tbl = 'admin_activity_logs' THEN
          INSERT INTO public.admin_activity_logs (admin_id, admin_name, admin_role, action, resource_type, resource_label)
          VALUES ('adm-x', 'X', 'OWNER', 'FORGED', 'test', 'x');
        END IF;
        RAISE EXCEPTION 'Role % unexpectedly inserted into public.%!', v_role, v_tbl;
      EXCEPTION WHEN SQLSTATE '42501' THEN
        NULL;
      END;

      -- UPDATE must be rejected (42501)
      BEGIN
        IF v_tbl = 'customers' THEN
          UPDATE public.customers SET full_name = 'Hacked';
        ELSIF v_tbl = 'admin_staff' THEN
          UPDATE public.admin_staff SET role = 'OWNER';
        ELSIF v_tbl = 'user_sessions' THEN
          UPDATE public.user_sessions SET revoked_at = now();
        ELSIF v_tbl = 'otp_challenges' THEN
          UPDATE public.otp_challenges SET attempts = 0;
        ELSIF v_tbl = 'admin_activity_logs' THEN
          UPDATE public.admin_activity_logs SET action = 'HACKED';
        END IF;
        RAISE EXCEPTION 'Role % unexpectedly ran UPDATE on public.%!', v_role, v_tbl;
      EXCEPTION WHEN SQLSTATE '42501' THEN
        NULL;
      END;

      -- DELETE must be rejected (42501)
      BEGIN
        EXECUTE format('DELETE FROM public.%I', v_tbl);
        RAISE EXCEPTION 'Role % unexpectedly ran DELETE on public.%!', v_role, v_tbl;
      EXCEPTION WHEN SQLSTATE '42501' THEN
        NULL;
      END;
    END LOOP;

    RESET ROLE;
  END LOOP;

  RAISE NOTICE 'PASS [4/6]: anon and authenticated roles denied across all 5 tables (SELECT/INSERT/UPDATE/DELETE).';
END
$$;

-- ------------------------------------------------------------------------------
-- 5. service_role Backend Access, All Enum Literals & Audit Log Protection
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_srv_auth_id  uuid := gen_random_uuid();
  v_srv_cust_id  text;
  v_srv_staff_id text;
  v_srv_sess_id  text;
  v_srv_otp_id   text;
  v_role_val     text;
  v_purpose_val  text;
  v_cnt          integer;
  v_auth_loop_id uuid;
BEGIN
  INSERT INTO auth.users (id, email) VALUES (v_srv_auth_id, 'service.test@videya.test');

  SET LOCAL ROLE service_role;

  -- Customers CRUD as service_role (including UPDATE firing set_updated_at trigger)
  INSERT INTO public.customers (
    auth_user_id, full_name, email, mobile, accepted_terms_at
  ) VALUES (
    v_srv_auth_id, 'Service Role Customer', 'service.test@videya.test', '+919888888888', now()
  )
  RETURNING id INTO v_srv_cust_id;

  SELECT count(*) INTO v_cnt FROM public.customers WHERE id = v_srv_cust_id;
  IF v_cnt <> 1 THEN
    RAISE EXCEPTION 'service_role could not read inserted customer row';
  END IF;

  UPDATE public.customers
     SET email_verified = true, mobile_verified = true
   WHERE id = v_srv_cust_id;

  -- Admin staff CRUD + all 5 RBAC roles accepted
  FOREACH v_role_val IN ARRAY ARRAY['OWNER', 'MANAGER', 'INVENTORY_STAFF', 'ORDER_STAFF', 'CONTENT_STAFF'] LOOP
    RESET ROLE;
    v_auth_loop_id := gen_random_uuid();
    INSERT INTO auth.users (id, email) VALUES (v_auth_loop_id, lower(v_role_val) || '.srv@videya.test');
    SET LOCAL ROLE service_role;

    INSERT INTO public.admin_staff (
      id, auth_user_id, name, email, role, active
    ) VALUES (
      'adm-srv-' || lower(v_role_val), v_auth_loop_id, v_role_val || ' User', lower(v_role_val) || '.srv@videya.test', v_role_val, true
    )
    RETURNING id INTO v_srv_staff_id;

    UPDATE public.admin_staff SET last_active_at = now() WHERE id = v_srv_staff_id;
  END LOOP;

  -- Sessions CRUD as service_role
  INSERT INTO public.user_sessions (
    principal_type, principal_id, auth_user_id, token_hash, expires_at
  ) VALUES (
    'admin', v_srv_staff_id, v_auth_loop_id, 'srv-token-hash-01', now() + interval '4 hours'
  )
  RETURNING id INTO v_srv_sess_id;

  UPDATE public.user_sessions SET revoked_at = now() WHERE id = v_srv_sess_id;
  DELETE FROM public.user_sessions WHERE id = v_srv_sess_id;

  -- OTP challenges CRUD + all 4 purposes accepted as service_role
  FOREACH v_purpose_val IN ARRAY ARRAY['customer_recovery', 'contact_verify', 'admin_recovery', 'staff_invite'] LOOP
    INSERT INTO public.otp_challenges (
      purpose, identifier_hash, principal_id, code_hash, max_attempts, expires_at
    ) VALUES (
      v_purpose_val, 'srv-ident-' || v_purpose_val, v_srv_cust_id, 'srv-code-' || v_purpose_val, 5, now() + interval '15 minutes'
    )
    RETURNING id INTO v_srv_otp_id;

    UPDATE public.otp_challenges SET attempts = attempts + 1, consumed_at = now() WHERE id = v_srv_otp_id;
    DELETE FROM public.otp_challenges WHERE id = v_srv_otp_id;
  END LOOP;

  -- Audit log append & read as service_role
  INSERT INTO public.admin_activity_logs (
    admin_id, admin_name, admin_role, action, resource_type, resource_label
  ) VALUES (
    'adm-own-test01', 'Aarav Mehta', 'OWNER', 'SERVICE_APPEND_TEST', 'admin_session', 'adm-own-test01'
  );

  SELECT count(*) INTO v_cnt FROM public.admin_activity_logs WHERE action = 'SERVICE_APPEND_TEST';
  IF v_cnt <> 1 THEN
    RAISE EXCEPTION 'service_role could not read appended audit log row';
  END IF;

  -- Even service_role MUST be blocked from UPDATE or DELETE on admin_activity_logs
  BEGIN
    UPDATE public.admin_activity_logs SET action = 'MODIFIED_BY_SERVICE';
    RAISE EXCEPTION 'service_role unexpectedly updated admin_activity_logs!';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    NULL;
  END;

  BEGIN
    DELETE FROM public.admin_activity_logs;
    RAISE EXCEPTION 'service_role unexpectedly deleted admin_activity_logs!';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    NULL;
  END;

  RESET ROLE;

  RAISE NOTICE 'PASS [5/6]: service_role backend CRUD, all RBAC/OTP enums, and audit log immutability verified.';
END
$$;

-- ------------------------------------------------------------------------------
-- 6. Verify 001_initial_owner_bootstrap Behavior (Pre-provisioned Auth User)
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_boot_auth_id uuid := gen_random_uuid();
  v_owner_count  integer;
  v_log_count    integer;
BEGIN
  DELETE FROM public.admin_staff WHERE role = 'OWNER';
  INSERT INTO auth.users (id, email) VALUES (v_boot_auth_id, 'bootstrap.owner@videya.test');

  PERFORM set_config('videya.owner_id', 'adm-owner-boot-01', true);
  PERFORM set_config('videya.owner_name', 'Bootstrap Owner', true);
  PERFORM set_config('videya.owner_email', 'bootstrap.owner@videya.test', true);

  -- Simulate seed logic inline and ensure constraints/triggers accept the seeded OWNER + audit log
  INSERT INTO public.admin_staff (
    id, auth_user_id, name, email, role, active, mfa_enabled, failed_login_attempts, locked_until
  )
  VALUES (
    current_setting('videya.owner_id', true),
    v_boot_auth_id,
    current_setting('videya.owner_name', true),
    current_setting('videya.owner_email', true),
    'OWNER',
    true,
    false,
    0,
    NULL
  );

  INSERT INTO public.admin_activity_logs (
    admin_id, admin_name, admin_role, action, resource_type, resource_label, after_value
  )
  VALUES (
    'adm-owner-boot-01',
    'Bootstrap Owner',
    'OWNER',
    'OWNER_BOOTSTRAPPED',
    'admin_staff',
    'adm-owner-boot-01',
    jsonb_build_object('role', 'OWNER', 'active', true)
  );

  SELECT count(*) INTO v_owner_count
    FROM public.admin_staff
   WHERE id = 'adm-owner-boot-01' AND role = 'OWNER' AND active = true;

  SELECT count(*) INTO v_log_count
    FROM public.admin_activity_logs
   WHERE admin_id = 'adm-owner-boot-01' AND action = 'OWNER_BOOTSTRAPPED';

  IF v_owner_count <> 1 OR v_log_count <> 1 THEN
    RAISE EXCEPTION 'Bootstrap verification failed (owner=%, log=%)', v_owner_count, v_log_count;
  END IF;

  RAISE NOTICE 'PASS [6/6]: Initial OWNER bootstrap schema & audit log compatibility verified.';
END
$$;

ROLLBACK;
