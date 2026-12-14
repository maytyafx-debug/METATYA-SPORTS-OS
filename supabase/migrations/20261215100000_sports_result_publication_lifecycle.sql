-- Controlled result lifecycle and publication for Sports OS.
-- Additive and tenant-scoped: no existing records are deleted or published.
BEGIN;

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
      ADD CONSTRAINT sports_results_status_check
      CHECK (status IN ('active', 'voided')) NOT VALID;
  END IF;
END $$;
ALTER TABLE public.sports_results VALIDATE CONSTRAINT sports_results_status_check;

CREATE INDEX IF NOT EXISTS sports_results_active_tenant_created_idx
  ON public.sports_results (tenant_id, created_at DESC)
  WHERE status = 'active';

CREATE TABLE IF NOT EXISTS public.sports_record_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE CASCADE,
  record_type text NOT NULL CHECK (record_type = 'result'),
  record_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('created', 'updated', 'published', 'unpublished', 'voided')),
  changed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  change_reason text NOT NULL,
  old_record jsonb,
  new_record jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sports_record_history_tenant_created_idx
  ON public.sports_record_history (tenant_id, created_at DESC);

ALTER TABLE public.sports_record_history ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sports_record_history_select_admin ON public.sports_record_history;
CREATE POLICY sports_record_history_select_admin
  ON public.sports_record_history FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    JOIN public.sports_tenants t ON t.id = m.tenant_id
    WHERE m.tenant_id = sports_record_history.tenant_id
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active' AND t.status = 'active'
      AND m.role IN ('owner', 'admin')
  ));
REVOKE ALL ON public.sports_record_history FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.sports_record_history TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.sports_record_history_id_seq TO authenticated;

CREATE OR REPLACE FUNCTION public.audit_sports_result_lifecycle()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $$
DECLARE
  v_action text;
  v_reason text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_action := 'created';
    v_reason := COALESCE(NULLIF(NEW.change_reason, ''), 'ثبت نتیجه');
    INSERT INTO public.sports_record_history
      (tenant_id, record_type, record_id, action, changed_by, change_reason, new_record)
    VALUES
      (NEW.tenant_id, 'result', NEW.id, v_action, auth.uid(), v_reason, to_jsonb(NEW));
    RETURN NEW;
  END IF;

  IF OLD.status = 'active' AND NEW.status = 'voided' THEN
    v_action := 'voided';
  ELSIF OLD.is_public IS DISTINCT FROM NEW.is_public THEN
    v_action := CASE WHEN NEW.is_public THEN 'published' ELSE 'unpublished' END;
  ELSE
    v_action := 'updated';
  END IF;
  v_reason := COALESCE(NULLIF(NEW.change_reason, ''), NULLIF(NEW.void_reason, ''), 'ویرایش نتیجه');

  INSERT INTO public.sports_record_history
    (tenant_id, record_type, record_id, action, changed_by, change_reason, old_record, new_record)
  VALUES
    (NEW.tenant_id, 'result', NEW.id, v_action, auth.uid(), v_reason, to_jsonb(OLD), to_jsonb(NEW));
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sports_results_lifecycle_audit ON public.sports_results;
CREATE TRIGGER sports_results_lifecycle_audit
  AFTER INSERT OR UPDATE ON public.sports_results
  FOR EACH ROW EXECUTE FUNCTION public.audit_sports_result_lifecycle();

-- Keep all writes tenant/RLS controlled; grant only the lifecycle columns needed by the API.
REVOKE UPDATE ON public.sports_results FROM authenticated;
GRANT UPDATE (member_id, event_id, score, rank, notes,
              status, change_reason, voided_at, voided_by, void_reason,
              is_public, published_at, published_by)
  ON public.sports_results TO authenticated;

CREATE OR REPLACE FUNCTION public.get_public_sports_feed(p_tenant_slug text)
RETURNS TABLE (
  item_type text,
  item_id uuid,
  title text,
  sport_type text,
  event_date timestamptz,
  location text,
  score numeric,
  rank integer,
  published_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT 'event'::text, e.id, e.title, e.sport_type, e.event_date,
         e.location, NULL::numeric, NULL::integer, e.published_at
  FROM public.sports_events e
  JOIN public.sports_tenants t ON t.id = e.tenant_id
  WHERE t.slug = trim(coalesce(p_tenant_slug, ''))
    AND t.status = 'active'
    AND e.status <> 'cancelled'
    AND e.is_public = true
  UNION ALL
  SELECT 'result'::text, r.id, e.title, e.sport_type, e.event_date,
         e.location, r.score, r.rank, r.published_at
  FROM public.sports_results r
  JOIN public.sports_events e ON e.id = r.event_id AND e.tenant_id = r.tenant_id
  JOIN public.sports_tenants t ON t.id = r.tenant_id
  WHERE t.slug = trim(coalesce(p_tenant_slug, ''))
    AND t.status = 'active'
    AND r.status = 'active'
    AND r.is_public = true
    AND e.status = 'completed'
    AND e.is_public = true
  ORDER BY published_at DESC NULLS LAST
  LIMIT 100;
$$;

REVOKE ALL ON FUNCTION public.get_public_sports_feed(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_sports_feed(text) TO anon, authenticated;

COMMIT;
