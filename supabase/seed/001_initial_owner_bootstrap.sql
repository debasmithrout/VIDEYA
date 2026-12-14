-- ==============================================================================
-- VIDEYA — Initial Store OWNER Bootstrap Seed (Zero-Secret Template)
-- File: supabase/seed/001_initial_owner_bootstrap.sql
--
-- SECURITY POLICY:
--   - NEVER store real passwords, password hashes, tokens, or API keys in SQL.
--   - Provision the OWNER user out-of-band in Supabase Auth FIRST using either:
--       (a) Supabase Dashboard -> Authentication -> Users -> Add user
--       (b) Supabase Auth Admin API (`auth.admin.createUser`) with a strong >=10-char
--           4-class password and `app_metadata: { "app_role": "OWNER" }`.
--
-- USAGE:
--   Optionally override the placeholder session settings before executing:
--     SET LOCAL videya.owner_id    = 'adm-owner-01';
--     SET LOCAL videya.owner_name  = 'Your Store Owner Name';
--     SET LOCAL videya.owner_email = 'your-owner@yourdomain.example';
--   Then run this file as a privileged role (`postgres` / `supabase_admin`).
--   If the target email has not yet been provisioned in `auth.users`, this script
--   emits an informational NOTICE and exits cleanly without creating insecure auth rows.
-- ==============================================================================

DO $$
DECLARE
  v_owner_id    text := COALESCE(NULLIF(btrim(current_setting('videya.owner_id', true)), ''), 'adm-owner-01');
  v_owner_name  text := COALESCE(NULLIF(btrim(current_setting('videya.owner_name', true)), ''), 'VIDEYA Store Owner');
  v_owner_email text := lower(COALESCE(NULLIF(btrim(current_setting('videya.owner_email', true)), ''), 'owner@videya.example'));
  v_auth_user_id uuid;
  v_existing_owner_id text;
BEGIN
  -- 1. Resolve pre-provisioned Supabase Auth identity by normalized email.
  SELECT u.id
    INTO v_auth_user_id
    FROM auth.users u
   WHERE lower(u.email) = v_owner_email
   LIMIT 1;

  IF v_auth_user_id IS NULL THEN
    RAISE NOTICE
      'VIDEYA bootstrap skipped: no auth.users record found for email "%". Create the OWNER user out-of-band via Supabase Auth Admin API/Dashboard first, then re-run 001_initial_owner_bootstrap.sql.',
      v_owner_email;
    RETURN;
  END IF;

  -- 2. Avoid duplicating bootstrap if an active OWNER or matching staff row already exists.
  SELECT s.id
    INTO v_existing_owner_id
    FROM public.admin_staff s
   WHERE s.id = v_owner_id
      OR lower(s.email) = v_owner_email
      OR s.auth_user_id = v_auth_user_id
      OR (s.role = 'OWNER' AND s.active = true)
   LIMIT 1;

  IF v_existing_owner_id IS NOT NULL THEN
    RAISE NOTICE
      'VIDEYA bootstrap skipped: OWNER/matching admin_staff record "%" already exists.',
      v_existing_owner_id;
    RETURN;
  END IF;

  -- 3. Insert active OWNER record into public.admin_staff.
  INSERT INTO public.admin_staff (
    id,
    auth_user_id,
    name,
    email,
    role,
    active,
    mfa_enabled,
    failed_login_attempts,
    locked_until
  )
  VALUES (
    v_owner_id,
    v_auth_user_id,
    v_owner_name,
    v_owner_email,
    'OWNER',
    true,
    false,
    0,
    NULL
  );

  -- 4. Record immutable audit trail entry for initial OWNER provisioning.
  INSERT INTO public.admin_activity_logs (
    admin_id,
    admin_name,
    admin_role,
    action,
    resource_type,
    resource_label,
    before_value,
    after_value,
    metadata_json
  )
  VALUES (
    v_owner_id,
    v_owner_name,
    'OWNER',
    'OWNER_BOOTSTRAPPED',
    'admin_staff',
    v_owner_id,
    NULL,
    jsonb_build_object(
      'id', v_owner_id,
      'email', v_owner_email,
      'role', 'OWNER',
      'active', true
    ),
    jsonb_build_object('source', '001_initial_owner_bootstrap.sql')
  );

  RAISE NOTICE
    'VIDEYA bootstrap complete: provisioned OWNER "%" (%) linked to auth_user_id %.',
    v_owner_id,
    v_owner_email,
    v_auth_user_id;
END
$$;
