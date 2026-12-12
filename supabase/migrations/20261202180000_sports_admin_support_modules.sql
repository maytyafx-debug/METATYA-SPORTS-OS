-- METATYA Sports OS: operational support registries with tenant isolation and append-only audit.
-- No rows are seeded; document attachments, external integrations, and official records are not configured here.
BEGIN;

CREATE TABLE public.sports_organization_units (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
  parent_unit_id uuid,
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 160),
  unit_type text NOT NULL CHECK (length(trim(unit_type)) BETWEEN 2 AND 80),
  description text CHECK (description IS NULL OR length(description) <= 2000),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived')),
  change_reason text CHECK (change_reason IS NULL OR length(change_reason) <= 500),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  archived_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, parent_unit_id)
    REFERENCES public.sports_organization_units(tenant_id, id) ON DELETE RESTRICT,
  CHECK (parent_unit_id IS NULL OR parent_unit_id <> id),
  CHECK ((status = 'archived') = (archived_at IS NOT NULL)),
  CHECK (archived_at IS NULL OR archived_by IS NOT NULL)
);
CREATE INDEX sports_organization_units_tenant_parent_idx
  ON public.sports_organization_units(tenant_id, parent_unit_id);

CREATE TABLE public.sports_correspondence_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
  direction text NOT NULL CHECK (direction IN ('incoming','outgoing','internal')),
  reference_number text CHECK (reference_number IS NULL OR length(trim(reference_number)) BETWEEN 1 AND 100),
  subject text NOT NULL CHECK (length(trim(subject)) BETWEEN 2 AND 240),
  sender_label text CHECK (sender_label IS NULL OR length(sender_label) <= 180),
  recipient_label text CHECK (recipient_label IS NULL OR length(recipient_label) <= 180),
  occurred_on date,
  notes text CHECK (notes IS NULL OR length(notes) <= 4000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed','archived')),
  change_reason text CHECK (change_reason IS NULL OR length(change_reason) <= 500),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  archived_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  CHECK ((status = 'archived') = (archived_at IS NOT NULL)),
  CHECK (archived_at IS NULL OR archived_by IS NOT NULL)
);
CREATE UNIQUE INDEX sports_correspondence_reference_unique
  ON public.sports_correspondence_records(tenant_id, lower(reference_number))
  WHERE reference_number IS NOT NULL;
CREATE INDEX sports_correspondence_tenant_status_date_idx
  ON public.sports_correspondence_records(tenant_id, status, occurred_on DESC);

CREATE TABLE public.sports_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 180),
  asset_tag text CHECK (asset_tag IS NULL OR length(trim(asset_tag)) BETWEEN 1 AND 100),
  category text CHECK (category IS NULL OR length(trim(category)) <= 100),
  quantity integer NOT NULL CHECK (quantity > 0),
  location_label text CHECK (location_label IS NULL OR length(location_label) <= 180),
  description text CHECK (description IS NULL OR length(description) <= 2000),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','maintenance','archived')),
  change_reason text CHECK (change_reason IS NULL OR length(change_reason) <= 500),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  archived_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  CHECK ((status = 'archived') = (archived_at IS NOT NULL)),
  CHECK (archived_at IS NULL OR archived_by IS NOT NULL)
);
CREATE UNIQUE INDEX sports_assets_tag_unique
  ON public.sports_assets(tenant_id, lower(asset_tag))
  WHERE asset_tag IS NOT NULL;
CREATE INDEX sports_assets_tenant_status_name_idx
  ON public.sports_assets(tenant_id, status, name);

CREATE TABLE public.sports_admin_record_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
  entity_type text NOT NULL CHECK (entity_type IN ('organization_unit','correspondence','asset')),
  record_id uuid NOT NULL,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  action text NOT NULL CHECK (action IN ('created','updated','status_changed','archived','restored')),
  reason text,
  before_values jsonb,
  after_values jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sports_admin_record_history_tenant_record_idx
  ON public.sports_admin_record_history(tenant_id, entity_type, record_id, created_at DESC);

ALTER TABLE public.sports_organization_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_organization_units FORCE ROW LEVEL SECURITY;
ALTER TABLE public.sports_correspondence_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_correspondence_records FORCE ROW LEVEL SECURITY;
ALTER TABLE public.sports_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_assets FORCE ROW LEVEL SECURITY;
ALTER TABLE public.sports_admin_record_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_admin_record_history FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.sports_organization_units, public.sports_correspondence_records,
  public.sports_assets, public.sports_admin_record_history FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.sports_organization_units, public.sports_correspondence_records,
  public.sports_assets, public.sports_admin_record_history TO authenticated;
GRANT INSERT (tenant_id, parent_unit_id, name, unit_type, description)
  ON public.sports_organization_units TO authenticated;
GRANT UPDATE (parent_unit_id, name, unit_type, description, status, change_reason)
  ON public.sports_organization_units TO authenticated;
GRANT INSERT (tenant_id, direction, reference_number, subject, sender_label, recipient_label, occurred_on, notes)
  ON public.sports_correspondence_records TO authenticated;
GRANT UPDATE (direction, reference_number, subject, sender_label, recipient_label, occurred_on, notes, status, change_reason)
  ON public.sports_correspondence_records TO authenticated;
GRANT INSERT (tenant_id, name, asset_tag, category, quantity, location_label, description)
  ON public.sports_assets TO authenticated;
GRANT UPDATE (name, asset_tag, category, quantity, location_label, description, status, change_reason)
  ON public.sports_assets TO authenticated;

-- Resolve tenant access from the existing membership model; do not trust user metadata.
CREATE OR REPLACE FUNCTION private.has_active_tenant_role(
  p_tenant_id uuid,
  p_allowed_roles text[] DEFAULT NULL
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.sports_tenant_memberships m
    JOIN public.sports_tenants t ON t.id = m.tenant_id
    WHERE m.tenant_id = p_tenant_id
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active'
      AND t.status = 'active'
      AND (p_allowed_roles IS NULL OR m.role = ANY(p_allowed_roles))
  );
$$;
REVOKE ALL ON FUNCTION private.has_active_tenant_role(uuid,text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.has_active_tenant_role(uuid,text[]) TO authenticated;

CREATE POLICY sports_organization_units_select_tenant
  ON public.sports_organization_units FOR SELECT TO authenticated
  USING (private.has_active_tenant_role(tenant_id, NULL));
CREATE POLICY sports_organization_units_insert_manager
  ON public.sports_organization_units FOR INSERT TO authenticated
  WITH CHECK (private.has_active_tenant_role(tenant_id, ARRAY['owner','admin']::text[]));
CREATE POLICY sports_organization_units_update_manager
  ON public.sports_organization_units FOR UPDATE TO authenticated
  USING (private.has_active_tenant_role(tenant_id, ARRAY['owner','admin']::text[]))
  WITH CHECK (private.has_active_tenant_role(tenant_id, ARRAY['owner','admin']::text[]));

CREATE POLICY sports_correspondence_select_manager
  ON public.sports_correspondence_records FOR SELECT TO authenticated
  USING (private.has_active_tenant_role(tenant_id, ARRAY['owner','admin']::text[]));
CREATE POLICY sports_correspondence_insert_manager
  ON public.sports_correspondence_records FOR INSERT TO authenticated
  WITH CHECK (private.has_active_tenant_role(tenant_id, ARRAY['owner','admin']::text[]));
CREATE POLICY sports_correspondence_update_manager
  ON public.sports_correspondence_records FOR UPDATE TO authenticated
  USING (private.has_active_tenant_role(tenant_id, ARRAY['owner','admin']::text[]))
  WITH CHECK (private.has_active_tenant_role(tenant_id, ARRAY['owner','admin']::text[]));

CREATE POLICY sports_assets_select_tenant_managers
  ON public.sports_assets FOR SELECT TO authenticated
  USING (private.has_active_tenant_role(tenant_id, ARRAY['owner','admin','staff']::text[]));
CREATE POLICY sports_assets_insert_tenant_managers
  ON public.sports_assets FOR INSERT TO authenticated
  WITH CHECK (private.has_active_tenant_role(tenant_id, ARRAY['owner','admin','staff']::text[]));
CREATE POLICY sports_assets_update_tenant_managers
  ON public.sports_assets FOR UPDATE TO authenticated
  USING (private.has_active_tenant_role(tenant_id, ARRAY['owner','admin','staff']::text[]))
  WITH CHECK (private.has_active_tenant_role(tenant_id, ARRAY['owner','admin','staff']::text[]));

CREATE POLICY sports_admin_record_history_select_manager
  ON public.sports_admin_record_history FOR SELECT TO authenticated
  USING (private.has_active_tenant_role(tenant_id, ARRAY['owner','admin']::text[]));
CREATE POLICY sports_admin_record_history_trigger_insert
  ON public.sports_admin_record_history FOR INSERT TO postgres
  WITH CHECK (true);

CREATE OR REPLACE FUNCTION private.prepare_sports_admin_record()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog
AS $$
DECLARE
  v_business_old jsonb;
  v_business_new jsonb;
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.created_by := auth.uid();
    NEW.updated_by := auth.uid();
    NEW.created_at := now();
    NEW.updated_at := now();
    IF NEW.status = 'archived' THEN
      RAISE EXCEPTION 'records must be created before they can be archived' USING ERRCODE = '22023';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
     OR NEW.created_by IS DISTINCT FROM OLD.created_by OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'record identity and tenant are immutable' USING ERRCODE = '42501';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status
     AND NOT private.has_active_tenant_role(OLD.tenant_id, ARRAY['owner','admin']::text[]) THEN
    RAISE EXCEPTION 'only tenant owners or admins may change lifecycle status' USING ERRCODE = '42501';
  END IF;

  v_business_old := to_jsonb(OLD) - ARRAY['updated_at','updated_by','change_reason','archived_at','archived_by'];
  v_business_new := to_jsonb(NEW) - ARRAY['updated_at','updated_by','change_reason','archived_at','archived_by'];
  IF v_business_old IS DISTINCT FROM v_business_new
     AND length(trim(coalesce(NEW.change_reason, ''))) < 5 THEN
    RAISE EXCEPTION 'a change reason of at least 5 characters is required' USING ERRCODE = '22023';
  END IF;

  IF NEW.status = 'archived' AND OLD.status <> 'archived' THEN
    NEW.archived_at := now();
    NEW.archived_by := auth.uid();
  ELSIF OLD.status = 'archived' AND NEW.status <> 'archived' THEN
    NEW.archived_at := NULL;
    NEW.archived_by := NULL;
  ELSE
    NEW.archived_at := OLD.archived_at;
    NEW.archived_by := OLD.archived_by;
  END IF;
  NEW.updated_by := auth.uid();
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.prepare_sports_admin_record() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.guard_sports_organization_unit_parent()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog
AS $$
DECLARE
  v_cycle boolean;
BEGIN
  IF NEW.parent_unit_id IS NULL THEN RETURN NEW; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.sports_organization_units p
    WHERE p.id = NEW.parent_unit_id AND p.tenant_id = NEW.tenant_id AND p.status = 'active'
  ) THEN
    RAISE EXCEPTION 'parent unit must be active in the same tenant' USING ERRCODE = '23503';
  END IF;
  WITH RECURSIVE ancestors(id, parent_unit_id) AS (
    SELECT p.id, p.parent_unit_id FROM public.sports_organization_units p
    WHERE p.id = NEW.parent_unit_id AND p.tenant_id = NEW.tenant_id
    UNION
    SELECT p.id, p.parent_unit_id FROM public.sports_organization_units p
    JOIN ancestors a ON p.id = a.parent_unit_id
    WHERE p.tenant_id = NEW.tenant_id
  )
  SELECT EXISTS (SELECT 1 FROM ancestors WHERE id = NEW.id) INTO v_cycle;
  IF v_cycle THEN
    RAISE EXCEPTION 'organization units cannot form a parent cycle' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.guard_sports_organization_unit_parent() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.guard_sports_admin_archive_parent()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog
AS $$
BEGIN
  IF TG_TABLE_NAME = 'sports_organization_units' AND NEW.status = 'archived' AND OLD.status <> 'archived'
     AND EXISTS (SELECT 1 FROM public.sports_organization_units c
       WHERE c.tenant_id = OLD.tenant_id AND c.parent_unit_id = OLD.id AND c.status = 'active') THEN
    RAISE EXCEPTION 'archive active child units before archiving the parent unit' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.guard_sports_admin_archive_parent() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.capture_sports_admin_record_history()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog
AS $$
DECLARE
  v_entity text;
  v_action text;
  v_before jsonb;
  v_after jsonb;
  v_actor uuid := auth.uid();
BEGIN
  v_entity := CASE TG_TABLE_NAME
    WHEN 'sports_organization_units' THEN 'organization_unit'
    WHEN 'sports_correspondence_records' THEN 'correspondence'
    ELSE 'asset'
  END;
  v_after := to_jsonb(NEW) - ARRAY['change_reason','created_by','updated_by','created_at','updated_at','archived_at','archived_by'];
  IF TG_OP = 'INSERT' THEN
    v_action := 'created';
    INSERT INTO public.sports_admin_record_history
      (tenant_id,entity_type,record_id,actor_id,action,reason,before_values,after_values)
    VALUES (NEW.tenant_id,v_entity,NEW.id,v_actor,v_action,NEW.change_reason,NULL,v_after);
    RETURN NEW;
  END IF;
  v_before := to_jsonb(OLD) - ARRAY['change_reason','created_by','updated_by','created_at','updated_at','archived_at','archived_by'];
  IF v_before IS NOT DISTINCT FROM v_after THEN RETURN NEW; END IF;
  v_action := CASE
    WHEN OLD.status <> 'archived' AND NEW.status = 'archived' THEN 'archived'
    WHEN OLD.status = 'archived' AND NEW.status <> 'archived' THEN 'restored'
    WHEN OLD.status IS DISTINCT FROM NEW.status THEN 'status_changed'
    ELSE 'updated'
  END;
  INSERT INTO public.sports_admin_record_history
    (tenant_id,entity_type,record_id,actor_id,action,reason,before_values,after_values)
  VALUES (NEW.tenant_id,v_entity,NEW.id,v_actor,v_action,NEW.change_reason,v_before,v_after);
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.capture_sports_admin_record_history() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.reject_sports_admin_record_delete()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog
AS $$
BEGIN
  RAISE EXCEPTION 'hard deletion is disabled; use an audited archive status' USING ERRCODE = '55000';
END;
$$;
REVOKE ALL ON FUNCTION private.reject_sports_admin_record_delete() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.reject_sports_admin_history_mutation()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog
AS $$
BEGIN
  RAISE EXCEPTION 'sports admin record history is append-only' USING ERRCODE = '55000';
END;
$$;
REVOKE ALL ON FUNCTION private.reject_sports_admin_history_mutation() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER sports_organization_units_metadata BEFORE INSERT OR UPDATE ON public.sports_organization_units
  FOR EACH ROW EXECUTE FUNCTION private.prepare_sports_admin_record();
CREATE TRIGGER sports_organization_units_parent_guard BEFORE INSERT OR UPDATE OF tenant_id,parent_unit_id ON public.sports_organization_units
  FOR EACH ROW EXECUTE FUNCTION private.guard_sports_organization_unit_parent();
CREATE TRIGGER sports_organization_units_archive_guard BEFORE UPDATE OF status ON public.sports_organization_units
  FOR EACH ROW EXECUTE FUNCTION private.guard_sports_admin_archive_parent();
CREATE TRIGGER sports_organization_units_history AFTER INSERT OR UPDATE ON public.sports_organization_units
  FOR EACH ROW EXECUTE FUNCTION private.capture_sports_admin_record_history();
CREATE TRIGGER sports_organization_units_no_delete BEFORE DELETE ON public.sports_organization_units
  FOR EACH ROW EXECUTE FUNCTION private.reject_sports_admin_record_delete();

CREATE TRIGGER sports_correspondence_metadata BEFORE INSERT OR UPDATE ON public.sports_correspondence_records
  FOR EACH ROW EXECUTE FUNCTION private.prepare_sports_admin_record();
CREATE TRIGGER sports_correspondence_history AFTER INSERT OR UPDATE ON public.sports_correspondence_records
  FOR EACH ROW EXECUTE FUNCTION private.capture_sports_admin_record_history();
CREATE TRIGGER sports_correspondence_no_delete BEFORE DELETE ON public.sports_correspondence_records
  FOR EACH ROW EXECUTE FUNCTION private.reject_sports_admin_record_delete();

CREATE TRIGGER sports_assets_metadata BEFORE INSERT OR UPDATE ON public.sports_assets
  FOR EACH ROW EXECUTE FUNCTION private.prepare_sports_admin_record();
CREATE TRIGGER sports_assets_history AFTER INSERT OR UPDATE ON public.sports_assets
  FOR EACH ROW EXECUTE FUNCTION private.capture_sports_admin_record_history();
CREATE TRIGGER sports_assets_no_delete BEFORE DELETE ON public.sports_assets
  FOR EACH ROW EXECUTE FUNCTION private.reject_sports_admin_record_delete();

CREATE TRIGGER sports_admin_record_history_immutable BEFORE UPDATE OR DELETE ON public.sports_admin_record_history
  FOR EACH ROW EXECUTE FUNCTION private.reject_sports_admin_history_mutation();

COMMENT ON TABLE public.sports_organization_units IS 'Private tenant-scoped organization-unit registry. No official units are seeded.';
COMMENT ON TABLE public.sports_correspondence_records IS 'Private metadata-only correspondence tracking. Attachments and integrations are not configured.';
COMMENT ON TABLE public.sports_assets IS 'Private tenant-scoped asset register. No inventory rows or valuations are seeded.';
COMMENT ON TABLE public.sports_admin_record_history IS 'Append-only manager-readable history for support registries.';

COMMIT;
