-- METATYA Sports OS: organization-scoped coach and referee directories.
-- Additive local migration. Client-facing deletion is intentionally unavailable;
-- records are archived/reactivated with an append-only audit trail instead.
BEGIN;

CREATE TABLE IF NOT EXISTS public.sports_coaches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
  full_name text NOT NULL CHECK (length(trim(full_name)) BETWEEN 2 AND 150),
  sport_catalogue_id uuid REFERENCES public.sports_catalogue(id) ON DELETE RESTRICT,
  sport_type text CHECK (sport_type IS NULL OR length(trim(sport_type)) <= 100),
  credential_level text CHECK (credential_level IS NULL OR length(trim(credential_level)) <= 120),
  credential_number text CHECK (credential_number IS NULL OR length(trim(credential_number)) <= 100),
  category text CHECK (category IS NULL OR length(trim(category)) <= 100),
  notes text CHECK (notes IS NULL OR length(trim(notes)) <= 1000),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  change_reason text CHECK (change_reason IS NULL OR length(trim(change_reason)) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.sports_referees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
  full_name text NOT NULL CHECK (length(trim(full_name)) BETWEEN 2 AND 150),
  sport_catalogue_id uuid REFERENCES public.sports_catalogue(id) ON DELETE RESTRICT,
  sport_type text CHECK (sport_type IS NULL OR length(trim(sport_type)) <= 100),
  credential_level text CHECK (credential_level IS NULL OR length(trim(credential_level)) <= 120),
  credential_number text CHECK (credential_number IS NULL OR length(trim(credential_number)) <= 100),
  category text CHECK (category IS NULL OR length(trim(category)) <= 100),
  notes text CHECK (notes IS NULL OR length(trim(notes)) <= 1000),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  change_reason text CHECK (change_reason IS NULL OR length(trim(change_reason)) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sports_coaches_tenant_status_idx
  ON public.sports_coaches(tenant_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS sports_referees_tenant_status_idx
  ON public.sports_referees(tenant_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.sports_personnel_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
  personnel_type text NOT NULL CHECK (personnel_type IN ('coach','referee')),
  record_id uuid NOT NULL,
  actor uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  action text NOT NULL CHECK (action IN ('created','updated','archived','restored')),
  reason text,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sports_personnel_history_record_idx
  ON public.sports_personnel_history(tenant_id, personnel_type, record_id, created_at DESC);

ALTER TABLE public.sports_coaches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_coaches FORCE ROW LEVEL SECURITY;
ALTER TABLE public.sports_referees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_referees FORCE ROW LEVEL SECURITY;
ALTER TABLE public.sports_personnel_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_personnel_history FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS sports_coaches_tenant_select ON public.sports_coaches;
CREATE POLICY sports_coaches_tenant_select ON public.sports_coaches
  FOR SELECT TO authenticated
  USING ((SELECT private.has_active_tenant_role(tenant_id, ARRAY['owner','admin','staff']::text[])));
DROP POLICY IF EXISTS sports_coaches_tenant_insert ON public.sports_coaches;
CREATE POLICY sports_coaches_tenant_insert ON public.sports_coaches
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_active_tenant_role(tenant_id, ARRAY['owner','admin','staff']::text[])));
DROP POLICY IF EXISTS sports_coaches_tenant_update ON public.sports_coaches;
CREATE POLICY sports_coaches_tenant_update ON public.sports_coaches
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_active_tenant_role(tenant_id, ARRAY['owner','admin','staff']::text[])))
  WITH CHECK ((SELECT private.has_active_tenant_role(tenant_id, ARRAY['owner','admin','staff']::text[])));

DROP POLICY IF EXISTS sports_referees_tenant_select ON public.sports_referees;
CREATE POLICY sports_referees_tenant_select ON public.sports_referees
  FOR SELECT TO authenticated
  USING ((SELECT private.has_active_tenant_role(tenant_id, ARRAY['owner','admin','staff']::text[])));
DROP POLICY IF EXISTS sports_referees_tenant_insert ON public.sports_referees;
CREATE POLICY sports_referees_tenant_insert ON public.sports_referees
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_active_tenant_role(tenant_id, ARRAY['owner','admin','staff']::text[])));
DROP POLICY IF EXISTS sports_referees_tenant_update ON public.sports_referees;
CREATE POLICY sports_referees_tenant_update ON public.sports_referees
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_active_tenant_role(tenant_id, ARRAY['owner','admin','staff']::text[])))
  WITH CHECK ((SELECT private.has_active_tenant_role(tenant_id, ARRAY['owner','admin','staff']::text[])));

DROP POLICY IF EXISTS sports_personnel_history_select_manager ON public.sports_personnel_history;
CREATE POLICY sports_personnel_history_select_manager ON public.sports_personnel_history
  FOR SELECT TO authenticated
  USING ((SELECT private.has_active_tenant_role(tenant_id, ARRAY['owner','admin']::text[])));
-- The append trigger is SECURITY DEFINER and owned by postgres. FORCE RLS
-- requires this narrow policy; authenticated clients have no INSERT grant.
DROP POLICY IF EXISTS sports_personnel_history_trigger_insert ON public.sports_personnel_history;
CREATE POLICY sports_personnel_history_trigger_insert ON public.sports_personnel_history
  FOR INSERT TO postgres WITH CHECK (true);

REVOKE ALL ON TABLE public.sports_coaches, public.sports_referees
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.sports_coaches, public.sports_referees TO authenticated;
GRANT INSERT (tenant_id, full_name, sport_catalogue_id, sport_type, credential_level, credential_number, category, notes)
  ON TABLE public.sports_coaches, public.sports_referees TO authenticated;
GRANT UPDATE (full_name, sport_catalogue_id, sport_type, credential_level, credential_number, category, notes, status, change_reason)
  ON TABLE public.sports_coaches, public.sports_referees TO authenticated;
REVOKE DELETE ON TABLE public.sports_coaches, public.sports_referees
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.sports_personnel_history FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.sports_personnel_history TO authenticated;

CREATE OR REPLACE FUNCTION private.touch_sports_personnel_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.touch_sports_personnel_updated_at() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.enforce_sports_personnel_change_reason()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog
AS $$
DECLARE
  v_old jsonb;
  v_new jsonb;
BEGIN
  IF TG_OP <> 'UPDATE' THEN RETURN NEW; END IF;
  IF OLD.status IS DISTINCT FROM NEW.status
     AND NOT private.has_active_tenant_role(OLD.tenant_id, ARRAY['owner','admin']::text[]) THEN
    RAISE EXCEPTION 'only tenant owners or admins may archive or restore personnel records'
      USING ERRCODE = '42501';
  END IF;
  v_old := jsonb_build_object(
    'full_name', OLD.full_name, 'sport_catalogue_id', OLD.sport_catalogue_id,
    'sport_type', OLD.sport_type, 'credential_level', OLD.credential_level,
    'credential_number', OLD.credential_number, 'category', OLD.category,
    'notes', OLD.notes, 'status', OLD.status
  );
  v_new := jsonb_build_object(
    'full_name', NEW.full_name, 'sport_catalogue_id', NEW.sport_catalogue_id,
    'sport_type', NEW.sport_type, 'credential_level', NEW.credential_level,
    'credential_number', NEW.credential_number, 'category', NEW.category,
    'notes', NEW.notes, 'status', NEW.status
  );
  IF v_old IS DISTINCT FROM v_new
     AND length(trim(coalesce(NEW.change_reason, ''))) < 5 THEN
    RAISE EXCEPTION 'a change reason of at least 5 characters is required'
      USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.enforce_sports_personnel_change_reason() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.capture_sports_personnel_history()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog
AS $$
DECLARE
  v_type text := CASE WHEN TG_TABLE_NAME = 'sports_coaches' THEN 'coach' ELSE 'referee' END;
  v_old jsonb;
  v_new jsonb;
  v_action text;
  v_actor uuid := auth.uid();
BEGIN
  v_new := jsonb_build_object(
    'id', NEW.id, 'tenant_id', NEW.tenant_id, 'full_name', NEW.full_name,
    'sport_catalogue_id', NEW.sport_catalogue_id, 'sport_type', NEW.sport_type,
    'credential_level', NEW.credential_level, 'credential_number', NEW.credential_number,
    'category', NEW.category, 'notes', NEW.notes, 'status', NEW.status,
    'created_at', NEW.created_at
  );
  IF TG_OP = 'INSERT' THEN
    v_action := 'created';
    INSERT INTO public.sports_personnel_history
      (tenant_id, personnel_type, record_id, actor, action, reason, old_data, new_data)
    VALUES (NEW.tenant_id, v_type, NEW.id, v_actor, v_action, NEW.change_reason, NULL, v_new);
    RETURN NEW;
  END IF;

  v_old := jsonb_build_object(
    'id', OLD.id, 'tenant_id', OLD.tenant_id, 'full_name', OLD.full_name,
    'sport_catalogue_id', OLD.sport_catalogue_id, 'sport_type', OLD.sport_type,
    'credential_level', OLD.credential_level, 'credential_number', OLD.credential_number,
    'category', OLD.category, 'notes', OLD.notes, 'status', OLD.status,
    'created_at', OLD.created_at
  );
  IF v_old IS NOT DISTINCT FROM v_new THEN RETURN NEW; END IF;
  v_action := CASE
    WHEN OLD.status = 'active' AND NEW.status = 'inactive' THEN 'archived'
    WHEN OLD.status = 'inactive' AND NEW.status = 'active' THEN 'restored'
    ELSE 'updated'
  END;
  INSERT INTO public.sports_personnel_history
    (tenant_id, personnel_type, record_id, actor, action, reason, old_data, new_data)
  VALUES (NEW.tenant_id, v_type, NEW.id, v_actor, v_action, NEW.change_reason, v_old, v_new);
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.capture_sports_personnel_history() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.reject_sports_personnel_history_mutation()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog
AS $$
BEGIN
  RAISE EXCEPTION 'sports personnel history is append-only' USING ERRCODE = '55000';
END;
$$;
REVOKE ALL ON FUNCTION private.reject_sports_personnel_history_mutation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS sports_coaches_change_reason_guard ON public.sports_coaches;
CREATE TRIGGER sports_coaches_change_reason_guard BEFORE UPDATE ON public.sports_coaches
  FOR EACH ROW EXECUTE FUNCTION private.enforce_sports_personnel_change_reason();
DROP TRIGGER IF EXISTS sports_coaches_touch_updated_at ON public.sports_coaches;
CREATE TRIGGER sports_coaches_touch_updated_at BEFORE UPDATE ON public.sports_coaches
  FOR EACH ROW EXECUTE FUNCTION private.touch_sports_personnel_updated_at();
DROP TRIGGER IF EXISTS sports_coaches_history ON public.sports_coaches;
CREATE TRIGGER sports_coaches_history AFTER INSERT OR UPDATE ON public.sports_coaches
  FOR EACH ROW EXECUTE FUNCTION private.capture_sports_personnel_history();

DROP TRIGGER IF EXISTS sports_referees_change_reason_guard ON public.sports_referees;
CREATE TRIGGER sports_referees_change_reason_guard BEFORE UPDATE ON public.sports_referees
  FOR EACH ROW EXECUTE FUNCTION private.enforce_sports_personnel_change_reason();
DROP TRIGGER IF EXISTS sports_referees_touch_updated_at ON public.sports_referees;
CREATE TRIGGER sports_referees_touch_updated_at BEFORE UPDATE ON public.sports_referees
  FOR EACH ROW EXECUTE FUNCTION private.touch_sports_personnel_updated_at();
DROP TRIGGER IF EXISTS sports_referees_history ON public.sports_referees;
CREATE TRIGGER sports_referees_history AFTER INSERT OR UPDATE ON public.sports_referees
  FOR EACH ROW EXECUTE FUNCTION private.capture_sports_personnel_history();

DROP TRIGGER IF EXISTS sports_personnel_history_immutable ON public.sports_personnel_history;
CREATE TRIGGER sports_personnel_history_immutable BEFORE UPDATE OR DELETE ON public.sports_personnel_history
  FOR EACH ROW EXECUTE FUNCTION private.reject_sports_personnel_history_mutation();

COMMIT;
