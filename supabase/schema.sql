-- ============================================================================
-- LB Hospital Report Delivery & Counter Management System
-- Supabase PostgreSQL Schema + Dual-Serial Atomic Function + Hardened RLS
-- ============================================================================
-- Run this ENTIRE script once inside:
--   Supabase Dashboard -> SQL Editor -> New Query -> Run
--
-- Notes:
-- - Zero demo/fake rows are inserted.
-- - Bootstrap Super Admin email: mdzakaria100np@gmail.com
-- - DELETE is blocked on all tables (immutable soft-archive policy).
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Core Table Factory (24 Hospital Tables)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.users (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.authorized_emails (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.roles (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.permissions (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.doctors (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.staff (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.marketing_persons (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.patients (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.appointments (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.referrals (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.rp_records (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.report_entries (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.report_deliveries (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.phone_calls (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.test_categories (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.tests (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.price_history (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ot_records (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ultrasound_accounts (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ecg_accounts (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.monthly_account_closures (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.settings (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.daily_notices (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 2. Performance Indexes & Dual-Serial Integrity Constraint
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_appointments_date_doc
  ON public.appointments ((data->>'date'), (data->>'doctorId'));

-- Prevents duplicate active serials per doctor, date, and serialType
CREATE UNIQUE INDEX IF NOT EXISTS idx_appointments_unique_serial
  ON public.appointments (
    (data->>'date'),
    (data->>'doctorId'),
    (COALESCE(data->>'serialType', 'Consultation')),
    ((data->>'serialNumber')::int)
  )
  WHERE is_deleted = FALSE;

CREATE INDEX IF NOT EXISTS idx_referrals_patient
  ON public.referrals ((data->>'patientId'));

CREATE INDEX IF NOT EXISTS idx_referrals_apt
  ON public.referrals ((data->>'relatedAppointmentId'));

CREATE INDEX IF NOT EXISTS idx_report_entries_date
  ON public.report_entries ((data->>'date'));

CREATE INDEX IF NOT EXISTS idx_report_deliveries_status
  ON public.report_deliveries ((data->>'deliveryStatus'));

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at
  ON public.audit_logs (created_at DESC);

-- ----------------------------------------------------------------------------
-- 3. Security Helper Functions (RLS)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.lb_touch_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.lb_current_email()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT COALESCE(
    NULLIF(LOWER(COALESCE(auth.jwt() ->> 'email', '')), ''),
    (SELECT LOWER(u.email) FROM auth.users u WHERE u.id = auth.uid()),
    ''
  );
$$;

CREATE OR REPLACE FUNCTION public.lb_is_verified_user()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT auth.uid() IS NOT NULL AND (
    COALESCE((auth.jwt() ->> 'email_verified')::boolean, FALSE) IS TRUE
    OR COALESCE((auth.jwt() -> 'user_metadata' ->> 'email_verified')::boolean, FALSE) IS TRUE
    OR EXISTS (
      SELECT 1 FROM auth.users u
      WHERE u.id = auth.uid() AND u.email_confirmed_at IS NOT NULL
    )
  );
$$;

CREATE OR REPLACE FUNCTION public.lb_is_bootstrap_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.lb_is_verified_user()
    AND public.lb_current_email() = 'mdzakaria100np@gmail.com';
$$;

CREATE OR REPLACE FUNCTION public.lb_is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.lb_is_bootstrap_admin()
    OR (
      public.lb_is_verified_user()
      AND EXISTS (
        SELECT 1 FROM public.users u
        WHERE u.id = auth.uid()::text
          AND u.data ->> 'role' = 'super_admin'
          AND u.data ->> 'status' = 'Active'
      )
    );
$$;

CREATE OR REPLACE FUNCTION public.lb_is_active_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.lb_is_bootstrap_admin()
    OR (
      public.lb_is_verified_user()
      AND EXISTS (
        SELECT 1 FROM public.users u
        WHERE u.id = auth.uid()::text
          AND u.data ->> 'status' = 'Active'
      )
    );
$$;

CREATE OR REPLACE FUNCTION public.lb_has_module(p_module TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.lb_is_super_admin()
    OR (
      public.lb_is_active_staff()
      AND EXISTS (
        SELECT 1 FROM public.permissions p
        WHERE p.id = auth.uid()::text
          AND COALESCE((p.data -> 'modules' ->> p_module)::boolean, FALSE) = TRUE
      )
    );
$$;

CREATE OR REPLACE FUNCTION public.lb_has_valid_invite()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.lb_is_verified_user()
    AND EXISTS (
      SELECT 1 FROM public.authorized_emails ae
      WHERE LOWER(ae.data ->> 'email') = public.lb_current_email()
        AND ae.data ->> 'status' = 'Pending'
    );
$$;

CREATE OR REPLACE FUNCTION public.lb_is_month_unlocked(p_closure_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT NOT EXISTS (
    SELECT 1 FROM public.monthly_account_closures mc
    WHERE mc.id = p_closure_id
      AND mc.data ->> 'status' = 'locked'
  );
$$;

-- Atomic dual-serial generator (Consultation vs ReportShow sequences)
CREATE OR REPLACE FUNCTION public.next_appointment_serial(
  p_date TEXT,
  p_doctor_id TEXT,
  p_serial_type TEXT DEFAULT 'Consultation'
)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_type TEXT;
  v_next INT;
BEGIN
  IF NOT (public.lb_has_module('appointments') OR public.lb_is_super_admin()) THEN
    RAISE EXCEPTION 'Unauthorized to allocate appointment serial';
  END IF;

  v_type := CASE WHEN p_serial_type = 'ReportShow' THEN 'ReportShow' ELSE 'Consultation' END;

  -- Transaction-scoped advisory lock prevents race conditions between two counters
  PERFORM pg_advisory_xact_lock(hashtext(p_date || '|' || p_doctor_id || '|' || v_type));

  SELECT COALESCE(MAX((a.data ->> 'serialNumber')::int), 0) + 1
    INTO v_next
    FROM public.appointments a
   WHERE a.data ->> 'date' = p_date
     AND a.data ->> 'doctorId' = p_doctor_id
     AND COALESCE(a.data ->> 'serialType', 'Consultation') = v_type;

  RETURN v_next;
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. Enable Updated-At Triggers & RLS on All Tables
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  t TEXT;
  tables TEXT[] := ARRAY[
    'users','authorized_emails','roles','permissions','doctors','staff',
    'marketing_persons','patients','appointments','referrals','rp_records',
    'report_entries','report_deliveries','phone_calls','test_categories',
    'tests','price_history','ot_records','ultrasound_accounts','ecg_accounts',
    'monthly_account_closures','audit_logs','settings','daily_notices'
  ];
BEGIN
  FOREACH t IN ARRAY tables LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated ON public.%I;', t, t);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.lb_touch_updated_at();',
      t, t
    );
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', t);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY;', t);
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- 5. Hardened Row Level Security Policies (No DELETE Allowed Anywhere)
-- ----------------------------------------------------------------------------

-- USERS
DROP POLICY IF EXISTS users_select ON public.users;
CREATE POLICY users_select ON public.users FOR SELECT
  USING (id = auth.uid()::text OR public.lb_is_super_admin());

DROP POLICY IF EXISTS users_insert ON public.users;
CREATE POLICY users_insert ON public.users FOR INSERT
  WITH CHECK (
    public.lb_is_super_admin()
    OR (id = auth.uid()::text AND public.lb_is_bootstrap_admin())
    OR (id = auth.uid()::text AND public.lb_has_valid_invite() AND data ->> 'role' <> 'super_admin')
  );

DROP POLICY IF EXISTS users_update ON public.users;
CREATE POLICY users_update ON public.users FOR UPDATE
  USING (public.lb_is_super_admin())
  WITH CHECK (public.lb_is_super_admin());

-- AUTHORIZED EMAILS
DROP POLICY IF EXISTS auth_emails_select ON public.authorized_emails;
CREATE POLICY auth_emails_select ON public.authorized_emails FOR SELECT
  USING (
    public.lb_is_super_admin()
    OR (public.lb_is_verified_user() AND LOWER(data ->> 'email') = public.lb_current_email())
  );

DROP POLICY IF EXISTS auth_emails_insert ON public.authorized_emails;
CREATE POLICY auth_emails_insert ON public.authorized_emails FOR INSERT
  WITH CHECK (public.lb_is_super_admin());

DROP POLICY IF EXISTS auth_emails_update ON public.authorized_emails;
CREATE POLICY auth_emails_update ON public.authorized_emails FOR UPDATE
  USING (
    public.lb_is_super_admin()
    OR (public.lb_is_verified_user() AND LOWER(data ->> 'email') = public.lb_current_email() AND data ->> 'status' = 'Pending')
  )
  WITH CHECK (
    public.lb_is_super_admin()
    OR (public.lb_is_verified_user() AND LOWER(data ->> 'email') = public.lb_current_email() AND data ->> 'status' = 'Claimed')
  );

-- ROLES
DROP POLICY IF EXISTS roles_select ON public.roles;
CREATE POLICY roles_select ON public.roles FOR SELECT USING (public.lb_is_active_staff());
DROP POLICY IF EXISTS roles_write ON public.roles;
CREATE POLICY roles_write ON public.roles FOR ALL
  USING (public.lb_is_super_admin()) WITH CHECK (public.lb_is_super_admin());

-- PERMISSIONS
DROP POLICY IF EXISTS perms_select ON public.permissions;
CREATE POLICY perms_select ON public.permissions FOR SELECT
  USING (id = auth.uid()::text OR public.lb_is_super_admin());

DROP POLICY IF EXISTS perms_insert ON public.permissions;
CREATE POLICY perms_insert ON public.permissions FOR INSERT
  WITH CHECK (
    public.lb_is_super_admin()
    OR (id = auth.uid()::text AND public.lb_is_bootstrap_admin())
    OR (id = auth.uid()::text AND public.lb_has_valid_invite() AND data ->> 'role' <> 'super_admin')
  );

DROP POLICY IF EXISTS perms_update ON public.permissions;
CREATE POLICY perms_update ON public.permissions FOR UPDATE
  USING (public.lb_is_super_admin()) WITH CHECK (public.lb_is_super_admin());

-- SETTINGS
DROP POLICY IF EXISTS settings_select ON public.settings;
CREATE POLICY settings_select ON public.settings FOR SELECT USING (public.lb_is_active_staff());
DROP POLICY IF EXISTS settings_insert ON public.settings;
CREATE POLICY settings_insert ON public.settings FOR INSERT WITH CHECK (public.lb_is_super_admin());
DROP POLICY IF EXISTS settings_update ON public.settings;
CREATE POLICY settings_update ON public.settings FOR UPDATE
  USING (public.lb_is_super_admin()) WITH CHECK (public.lb_is_super_admin());

-- AUDIT LOGS (Append-Only)
DROP POLICY IF EXISTS audit_select ON public.audit_logs;
CREATE POLICY audit_select ON public.audit_logs FOR SELECT
  USING (public.lb_is_super_admin() OR public.lb_has_module('audit_logs'));

DROP POLICY IF EXISTS audit_insert ON public.audit_logs;
CREATE POLICY audit_insert ON public.audit_logs FOR INSERT
  WITH CHECK (public.lb_is_active_staff() AND data ->> 'actorUid' = auth.uid()::text);

-- OPERATIONAL TABLES: READ FOR ACTIVE STAFF, WRITE BY MODULE OR SUPER ADMIN
DO $$
DECLARE
  rec RECORD;
  specs JSONB := '[
    {"tbl":"doctors","mods":["doctors"]},
    {"tbl":"staff","mods":["staff"]},
    {"tbl":"marketing_persons","mods":["marketing"]},
    {"tbl":"patients","mods":["patients","appointments","report_entry","referrals","ot_management"]},
    {"tbl":"appointments","mods":["appointments"]},
    {"tbl":"referrals","mods":["referrals","rp_register"]},
    {"tbl":"rp_records","mods":["rp_register","referrals"]},
    {"tbl":"report_entries","mods":["report_entry","report_delivery"]},
    {"tbl":"report_deliveries","mods":["report_delivery","report_entry"]},
    {"tbl":"phone_calls","mods":["phone_calls"]},
    {"tbl":"test_categories","mods":["test_prices"]},
    {"tbl":"tests","mods":["test_prices"]},
    {"tbl":"price_history","mods":["test_prices"]},
    {"tbl":"ot_records","mods":["ot_management"]},
    {"tbl":"daily_notices","mods":["dashboard","appointments"]}
  ]'::jsonb;
  cond TEXT;
  m TEXT;
BEGIN
  FOR rec IN SELECT * FROM jsonb_to_recordset(specs) AS x(tbl TEXT, mods JSONB) LOOP
    cond := 'public.lb_is_super_admin()';
    FOR m IN SELECT jsonb_array_elements_text(rec.mods) LOOP
      cond := cond || format(' OR public.lb_has_module(%L)', m);
    END LOOP;

    EXECUTE format('DROP POLICY IF EXISTS %I_select ON public.%I;', rec.tbl, rec.tbl);
    EXECUTE format(
      'CREATE POLICY %I_select ON public.%I FOR SELECT USING (public.lb_is_active_staff());',
      rec.tbl, rec.tbl
    );

    EXECUTE format('DROP POLICY IF EXISTS %I_insert ON public.%I;', rec.tbl, rec.tbl);
    EXECUTE format(
      'CREATE POLICY %I_insert ON public.%I FOR INSERT WITH CHECK (%s);',
      rec.tbl, rec.tbl, cond
    );

    EXECUTE format('DROP POLICY IF EXISTS %I_update ON public.%I;', rec.tbl, rec.tbl);
    EXECUTE format(
      'CREATE POLICY %I_update ON public.%I FOR UPDATE USING (%s) WITH CHECK (%s);',
      rec.tbl, rec.tbl, cond, cond
    );
  END LOOP;
END $$;

-- ULTRASOUND & ECG ACCOUNTS (Respect Monthly Lock)
DROP POLICY IF EXISTS us_select ON public.ultrasound_accounts;
CREATE POLICY us_select ON public.ultrasound_accounts FOR SELECT USING (public.lb_is_active_staff());
DROP POLICY IF EXISTS us_insert ON public.ultrasound_accounts;
CREATE POLICY us_insert ON public.ultrasound_accounts FOR INSERT
  WITH CHECK (
    public.lb_is_super_admin()
    OR (public.lb_has_module('ultrasound_accounts') AND public.lb_is_month_unlocked(data ->> 'closureDocId'))
  );
DROP POLICY IF EXISTS us_update ON public.ultrasound_accounts;
CREATE POLICY us_update ON public.ultrasound_accounts FOR UPDATE
  USING (
    public.lb_is_super_admin()
    OR (public.lb_has_module('ultrasound_accounts') AND public.lb_is_month_unlocked(data ->> 'closureDocId'))
  )
  WITH CHECK (
    public.lb_is_super_admin()
    OR (public.lb_has_module('ultrasound_accounts') AND public.lb_is_month_unlocked(data ->> 'closureDocId'))
  );

DROP POLICY IF EXISTS ecg_select ON public.ecg_accounts;
CREATE POLICY ecg_select ON public.ecg_accounts FOR SELECT USING (public.lb_is_active_staff());
DROP POLICY IF EXISTS ecg_insert ON public.ecg_accounts;
CREATE POLICY ecg_insert ON public.ecg_accounts FOR INSERT
  WITH CHECK (
    public.lb_is_super_admin()
    OR (public.lb_has_module('ecg_accounts') AND public.lb_is_month_unlocked(data ->> 'closureDocId'))
  );
DROP POLICY IF EXISTS ecg_update ON public.ecg_accounts;
CREATE POLICY ecg_update ON public.ecg_accounts FOR UPDATE
  USING (
    public.lb_is_super_admin()
    OR (public.lb_has_module('ecg_accounts') AND public.lb_is_month_unlocked(data ->> 'closureDocId'))
  )
  WITH CHECK (
    public.lb_is_super_admin()
    OR (public.lb_has_module('ecg_accounts') AND public.lb_is_month_unlocked(data ->> 'closureDocId'))
  );

-- MONTHLY ACCOUNT CLOSURES (Super Admin Only Write)
DROP POLICY IF EXISTS mc_select ON public.monthly_account_closures;
CREATE POLICY mc_select ON public.monthly_account_closures FOR SELECT USING (public.lb_is_active_staff());
DROP POLICY IF EXISTS mc_insert ON public.monthly_account_closures;
CREATE POLICY mc_insert ON public.monthly_account_closures FOR INSERT WITH CHECK (public.lb_is_super_admin());
DROP POLICY IF EXISTS mc_update ON public.monthly_account_closures;
CREATE POLICY mc_update ON public.monthly_account_closures FOR UPDATE
  USING (public.lb_is_super_admin()) WITH CHECK (public.lb_is_super_admin());

-- Allow authenticated schema/table access (enforced by RLS above; DELETE stays revoked)
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO authenticated;
REVOKE DELETE ON ALL TABLES IN SCHEMA public FROM anon, authenticated;

-- Allow authenticated RPC & RLS helper execution
GRANT EXECUTE ON FUNCTION public.lb_current_email() TO authenticated;
GRANT EXECUTE ON FUNCTION public.lb_is_verified_user() TO authenticated;
GRANT EXECUTE ON FUNCTION public.lb_is_bootstrap_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.lb_is_super_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.lb_is_active_staff() TO authenticated;
GRANT EXECUTE ON FUNCTION public.lb_has_module(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.lb_has_valid_invite() TO authenticated;
GRANT EXECUTE ON FUNCTION public.lb_is_month_unlocked(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.next_appointment_serial(TEXT, TEXT, TEXT) TO authenticated;

