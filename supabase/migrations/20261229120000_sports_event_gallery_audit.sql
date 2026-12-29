-- Append-only audit history for event gallery media changes.
-- Keeps media history after a media row is removed; no production data is touched here.
BEGIN;

CREATE TABLE IF NOT EXISTS public.sports_event_media_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
  media_id uuid NOT NULL,
  actor uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  action text NOT NULL CHECK (action IN ('created','updated','deleted')),
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sports_event_media_history_tenant_media_idx
  ON public.sports_event_media_history (tenant_id, media_id, created_at DESC);

ALTER TABLE public.sports_event_media_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_event_media_history FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS sports_event_media_history_manager_select
  ON public.sports_event_media_history;
CREATE POLICY sports_event_media_history_manager_select
  ON public.sports_event_media_history FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id = sports_event_media_history.tenant_id
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active' AND m.role IN ('owner','admin')
  ));

DROP POLICY IF EXISTS sports_event_media_history_trigger_insert
  ON public.sports_event_media_history;
CREATE POLICY sports_event_media_history_trigger_insert
  ON public.sports_event_media_history FOR INSERT TO postgres
  WITH CHECK (true);

REVOKE ALL ON public.sports_event_media_history FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.sports_event_media_history TO authenticated;

CREATE OR REPLACE FUNCTION private.capture_sports_event_media_history()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.sports_event_media_history
      (tenant_id, media_id, actor, action, old_data, new_data)
    VALUES
      (NEW.tenant_id, NEW.id, v_actor, 'created', NULL, to_jsonb(NEW));
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    IF to_jsonb(OLD) IS DISTINCT FROM to_jsonb(NEW) THEN
      INSERT INTO public.sports_event_media_history
        (tenant_id, media_id, actor, action, old_data, new_data)
      VALUES
        (NEW.tenant_id, NEW.id, v_actor, 'updated', to_jsonb(OLD), to_jsonb(NEW));
    END IF;
    RETURN NEW;
  ELSE
    INSERT INTO public.sports_event_media_history
      (tenant_id, media_id, actor, action, old_data, new_data)
    VALUES
      (OLD.tenant_id, OLD.id, v_actor, 'deleted', to_jsonb(OLD), NULL);
    RETURN OLD;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION private.capture_sports_event_media_history()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS sports_event_media_history_capture
  ON public.sports_event_media;
CREATE TRIGGER sports_event_media_history_capture
  AFTER INSERT OR UPDATE OR DELETE ON public.sports_event_media
  FOR EACH ROW EXECUTE FUNCTION private.capture_sports_event_media_history();

CREATE OR REPLACE FUNCTION private.reject_sports_event_media_history_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  RAISE EXCEPTION 'sports event media history is append-only'
    USING ERRCODE = '55000';
END;
$$;
REVOKE ALL ON FUNCTION private.reject_sports_event_media_history_mutation()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS sports_event_media_history_immutable
  ON public.sports_event_media_history;
CREATE TRIGGER sports_event_media_history_immutable
  BEFORE UPDATE OR DELETE ON public.sports_event_media_history
  FOR EACH ROW EXECUTE FUNCTION private.reject_sports_event_media_history_mutation();

COMMIT;
