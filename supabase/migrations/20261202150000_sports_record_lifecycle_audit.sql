-- Sports record lifecycle audit and safe soft-delete support.
-- Additive, transactional, idempotent; hard DELETE remains unavailable to client roles.
BEGIN;

ALTER TABLE public.sports_members
  ADD COLUMN IF NOT EXISTS change_reason text;
ALTER TABLE public.sports_events
  ADD COLUMN IF NOT EXISTS change_reason text;
ALTER TABLE public.sports_results
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS change_reason text,
  ADD COLUMN IF NOT EXISTS voided_at timestamptz,
  ADD COLUMN IF NOT EXISTS voided_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS void_reason text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.sports_results'::regclass
      AND conname = 'sports_results_status_check'
  ) THEN
    ALTER TABLE public.sports_results
      ADD CONSTRAINT sports_results_status_check CHECK (status IN ('active','voided'));
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS sports_results_active_public_idx
  ON public.sports_results(tenant_id, created_at DESC)
  WHERE status = 'active';

-- The existing member INSERT/UPDATE column grants are intentionally narrow;
-- keep the application write surface narrow and prevent direct status forgery.
REVOKE INSERT, UPDATE ON TABLE public.sports_members, public.sports_events, public.sports_results
  FROM PUBLIC, anon, authenticated;
GRANT INSERT (tenant_id, full_name, sport_type, sport_catalogue_id, membership_number, category, status)
  ON TABLE public.sports_members TO authenticated;
GRANT INSERT (tenant_id, title, sport_type, sport_catalogue_id, event_date, location)
  ON TABLE public.sports_events TO authenticated;
GRANT INSERT (tenant_id, member_id, event_id, score, rank, notes)
  ON TABLE public.sports_results TO authenticated;
GRANT UPDATE (full_name, sport_type, sport_catalogue_id, membership_number, category, status, change_reason)
  ON TABLE public.sports_members TO authenticated;
GRANT UPDATE (title, sport_type, sport_catalogue_id, event_date, location, status, change_reason)
  ON TABLE public.sports_events TO authenticated;
GRANT UPDATE (member_id, event_id, score, rank, notes, status, is_public, change_reason)
  ON TABLE public.sports_results TO authenticated;

-- Column-level grants survive a table-level REVOKE; explicitly remove legacy
-- client grants for tenant reassignment, event/result status creation and void metadata.
REVOKE UPDATE (tenant_id) ON TABLE public.sports_members, public.sports_events, public.sports_results
  FROM PUBLIC, anon, authenticated;
REVOKE INSERT (status) ON TABLE public.sports_events, public.sports_results
  FROM PUBLIC, anon, authenticated;
REVOKE UPDATE (voided_at, voided_by, void_reason) ON TABLE public.sports_results
  FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS sports_members_delete_admin ON public.sports_members;
DROP POLICY IF EXISTS sports_events_delete_admin ON public.sports_events;
DROP POLICY IF EXISTS sports_results_delete_admin ON public.sports_results;

CREATE OR REPLACE FUNCTION private.enforce_sports_member_change_reason()
RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog
AS $$
BEGIN
  IF (to_jsonb(NEW) - 'change_reason') IS DISTINCT FROM (to_jsonb(OLD) - 'change_reason')
     AND length(trim(coalesce(NEW.change_reason, ''))) < 5 THEN
    RAISE EXCEPTION 'a change reason of at least 5 characters is required for member updates'
      USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.enforce_sports_member_change_reason() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS sports_members_change_reason_guard ON public.sports_members;
CREATE TRIGGER sports_members_change_reason_guard
  BEFORE UPDATE ON public.sports_members
  FOR EACH ROW EXECUTE FUNCTION private.enforce_sports_member_change_reason();

CREATE TABLE IF NOT EXISTS public.sports_record_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE CASCADE,
  record_type text NOT NULL CHECK (record_type IN ('event','result')),
  record_id uuid NOT NULL,
  actor uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  action text NOT NULL CHECK (action IN ('created','updated','cancelled','voided')),
  reason text,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sports_record_history_tenant_record_idx
  ON public.sports_record_history(tenant_id, record_type, record_id, created_at DESC);

ALTER TABLE public.sports_record_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_record_history FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sports_record_history_select_manager ON public.sports_record_history;
CREATE POLICY sports_record_history_select_manager
  ON public.sports_record_history FOR SELECT TO authenticated
  USING ((SELECT private.has_active_tenant_role(
    tenant_id, ARRAY['owner','admin']::text[]
  )));

-- The trigger function is owned by the migration role (postgres). FORCE RLS
-- applies to the table owner too, so allow only that definer role to append.
DROP POLICY IF EXISTS sports_record_history_trigger_insert ON public.sports_record_history;
CREATE POLICY sports_record_history_trigger_insert
  ON public.sports_record_history FOR INSERT TO postgres
  WITH CHECK (true);

REVOKE ALL ON TABLE public.sports_record_history FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.sports_record_history TO authenticated;

CREATE OR REPLACE FUNCTION private.sports_record_history_payload(
  p_record_type text,
  p_row jsonb
) RETURNS jsonb
LANGUAGE sql IMMUTABLE SECURITY DEFINER SET search_path = pg_catalog
AS $$
  SELECT CASE p_record_type
    WHEN 'event' THEN jsonb_build_object(
      'id', p_row->'id', 'tenant_id', p_row->'tenant_id',
      'title', p_row->'title', 'sport_type', p_row->'sport_type',
      'event_date', p_row->'event_date', 'location', p_row->'location',
      'status', p_row->'status', 'is_public', p_row->'is_public',
      'published_at', p_row->'published_at', 'published_by', p_row->'published_by',
      'created_at', p_row->'created_at'
    )
    WHEN 'result' THEN jsonb_build_object(
      'id', p_row->'id', 'tenant_id', p_row->'tenant_id',
      'member_id', p_row->'member_id', 'event_id', p_row->'event_id',
      'score', p_row->'score', 'rank', p_row->'rank', 'notes', p_row->'notes',
      'status', p_row->'status', 'is_public', p_row->'is_public',
      'published_at', p_row->'published_at', 'published_by', p_row->'published_by',
      'voided_at', p_row->'voided_at', 'voided_by', p_row->'voided_by',
      'created_at', p_row->'created_at'
    )
  END;
$$;
REVOKE ALL ON FUNCTION private.sports_record_history_payload(text,jsonb)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.capture_sports_record_history()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public
AS $$
DECLARE
  v_type text := CASE WHEN TG_TABLE_NAME = 'sports_events' THEN 'event' ELSE 'result' END;
  v_old jsonb;
  v_new jsonb;
  v_action text;
  v_reason text;
  v_actor uuid := auth.uid();
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_new := private.sports_record_history_payload(v_type, to_jsonb(NEW));
    v_action := CASE
      WHEN v_type = 'event' AND NEW.status = 'cancelled' THEN 'cancelled'
      WHEN v_type = 'result' AND NEW.status = 'voided' THEN 'voided'
      ELSE 'created' END;
    v_reason := NEW.change_reason;
    INSERT INTO public.sports_record_history
      (tenant_id, record_type, record_id, actor, action, reason, old_data, new_data)
    VALUES (NEW.tenant_id, v_type, NEW.id, v_actor, v_action, v_reason, NULL, v_new);
    RETURN NEW;
  END IF;

  v_old := private.sports_record_history_payload(v_type, to_jsonb(OLD));
  v_new := private.sports_record_history_payload(v_type, to_jsonb(NEW));
  IF v_old IS NOT DISTINCT FROM v_new THEN RETURN NEW; END IF;

  v_action := CASE
    WHEN v_type = 'event' AND OLD.status IS DISTINCT FROM NEW.status
         AND NEW.status = 'cancelled' THEN 'cancelled'
    WHEN v_type = 'result' AND OLD.status IS DISTINCT FROM NEW.status
         AND NEW.status = 'voided' THEN 'voided'
    ELSE 'updated' END;
  v_reason := NEW.change_reason;
  INSERT INTO public.sports_record_history
    (tenant_id, record_type, record_id, actor, action, reason, old_data, new_data)
  VALUES (NEW.tenant_id, v_type, NEW.id, v_actor, v_action, v_reason, v_old, v_new);
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.capture_sports_record_history() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.enforce_sports_record_lifecycle()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_old_payload jsonb;
  v_new_payload jsonb;
BEGIN
  IF TG_OP <> 'UPDATE' THEN RETURN NEW; END IF;

  IF TG_TABLE_NAME = 'sports_results' THEN
    IF OLD.status = 'voided' AND NEW.status = 'active' THEN
      RAISE EXCEPTION 'voided results cannot be reactivated; create a correction result'
        USING ERRCODE = '22023';
    END IF;
    IF NEW.status = 'voided' AND OLD.status IS DISTINCT FROM 'voided' THEN
      IF v_actor IS NULL THEN
        RAISE EXCEPTION 'voiding a result requires an authenticated actor' USING ERRCODE = '28000';
      END IF;
      IF NOT private.has_active_tenant_role(OLD.tenant_id, ARRAY['owner']::text[]) THEN
        RAISE EXCEPTION 'only the tenant owner may void a result' USING ERRCODE = '42501';
      END IF;
      NEW.voided_at := COALESCE(NEW.voided_at, now());
      NEW.voided_by := v_actor;
      NEW.void_reason := NEW.change_reason;
    ELSIF NEW.status <> 'voided' THEN
      NEW.voided_at := NULL;
      NEW.voided_by := NULL;
      NEW.void_reason := NULL;
    END IF;
    IF OLD.status IS DISTINCT FROM NEW.status
       AND NEW.status = 'voided'
       AND length(trim(coalesce(NEW.change_reason, ''))) < 5 THEN
      RAISE EXCEPTION 'a void reason of at least 5 characters is required' USING ERRCODE = '22023';
    END IF;
    v_old_payload := private.sports_record_history_payload('result', to_jsonb(OLD));
    v_new_payload := private.sports_record_history_payload('result', to_jsonb(NEW));
  ELSE
    v_old_payload := private.sports_record_history_payload('event', to_jsonb(OLD));
    v_new_payload := private.sports_record_history_payload('event', to_jsonb(NEW));
  END IF;

  IF v_actor IS NOT NULL AND v_old_payload IS DISTINCT FROM v_new_payload
     AND length(trim(coalesce(NEW.change_reason, ''))) < 5 THEN
    RAISE EXCEPTION 'a change reason of at least 5 characters is required for material updates'
      USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.enforce_sports_record_lifecycle() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS sports_events_lifecycle_guard ON public.sports_events;
CREATE TRIGGER sports_events_lifecycle_guard
  BEFORE UPDATE ON public.sports_events
  FOR EACH ROW EXECUTE FUNCTION private.enforce_sports_record_lifecycle();
DROP TRIGGER IF EXISTS sports_results_lifecycle_guard ON public.sports_results;
CREATE TRIGGER sports_results_lifecycle_guard
  BEFORE UPDATE ON public.sports_results
  FOR EACH ROW EXECUTE FUNCTION private.enforce_sports_record_lifecycle();

DROP TRIGGER IF EXISTS sports_events_record_history ON public.sports_events;
CREATE TRIGGER sports_events_record_history
  AFTER INSERT OR UPDATE ON public.sports_events
  FOR EACH ROW EXECUTE FUNCTION private.capture_sports_record_history();
DROP TRIGGER IF EXISTS sports_results_record_history ON public.sports_results;
CREATE TRIGGER sports_results_record_history
  AFTER INSERT OR UPDATE ON public.sports_results
  FOR EACH ROW EXECUTE FUNCTION private.capture_sports_record_history();

CREATE OR REPLACE FUNCTION private.reject_sports_record_history_mutation()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog
AS $$
BEGIN
  RAISE EXCEPTION 'sports record history is append-only' USING ERRCODE = '55000';
END;
$$;
REVOKE ALL ON FUNCTION private.reject_sports_record_history_mutation() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS sports_record_history_immutable ON public.sports_record_history;
CREATE TRIGGER sports_record_history_immutable
  BEFORE UPDATE OR DELETE ON public.sports_record_history
  FOR EACH ROW EXECUTE FUNCTION private.reject_sports_record_history_mutation();

-- Preserve the existing feed shape and all publication/tenant gates while hiding
-- cancelled events and voided results.
CREATE OR REPLACE FUNCTION public.get_public_sports_feed(p_tenant_slug text)
RETURNS TABLE (
  item_type text, item_id uuid, title text, sport_type text,
  event_date timestamptz, location text, score numeric, rank integer,
  published_at timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public
AS $$
  SELECT 'event'::text, e.id, e.title, e.sport_type, e.event_date,
         e.location, NULL::numeric, NULL::integer, e.published_at
  FROM public.sports_events e
  JOIN public.sports_tenants t ON t.id = e.tenant_id
  WHERE t.slug = trim(coalesce(p_tenant_slug, ''))
    AND t.status = 'active' AND e.status <> 'cancelled' AND e.is_public = true
  UNION ALL
  SELECT 'result'::text, r.id, e.title, e.sport_type, e.event_date,
         e.location, r.score, r.rank, r.published_at
  FROM public.sports_results r
  JOIN public.sports_events e ON e.id = r.event_id AND e.tenant_id = r.tenant_id
  JOIN public.sports_tenants t ON t.id = r.tenant_id
  WHERE t.slug = trim(coalesce(p_tenant_slug, ''))
    AND t.status = 'active' AND r.status = 'active'
    AND e.status <> 'cancelled' AND r.is_public = true AND e.is_public = true
  ORDER BY published_at DESC NULLS LAST
  LIMIT 100;
$$;
REVOKE ALL ON FUNCTION public.get_public_sports_feed(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_sports_feed(text) TO anon, authenticated;

-- Preserve the already-established no-hard-delete contract.
REVOKE DELETE ON TABLE public.sports_members, public.sports_events, public.sports_results
  FROM PUBLIC, anon, authenticated;

COMMIT;
