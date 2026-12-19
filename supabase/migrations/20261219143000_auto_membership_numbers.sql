-- Automatic, tenant-scoped membership numbers.
-- Existing membership numbers are preserved; only new member rows receive a generated code.
BEGIN;

CREATE TABLE IF NOT EXISTS public.sports_membership_counters (
  tenant_id uuid PRIMARY KEY REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
  prefix text NOT NULL CHECK (prefix ~ '^[A-Z0-9]{2,6}$'),
  last_value bigint NOT NULL DEFAULT 0 CHECK (last_value >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.sports_membership_counters FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.sports_members
    WHERE membership_number IS NOT NULL AND btrim(membership_number) <> ''
    GROUP BY tenant_id, membership_number
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Duplicate existing membership numbers detected; resolve them before enabling automatic numbering.';
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS sports_members_tenant_membership_number_uidx
  ON public.sports_members(tenant_id, membership_number)
  WHERE membership_number IS NOT NULL AND btrim(membership_number) <> '';

-- Resume each tenant's sequence above any pre-existing code that already uses this format.
INSERT INTO public.sports_membership_counters (tenant_id, prefix, last_value)
SELECT t.id,
  CASE WHEN t.slug = 'ilam-shooting' THEN 'ILS'
       ELSE upper(left(regexp_replace(t.slug, '[^a-zA-Z0-9]', '', 'g'), 4)) END,
  coalesce(max(nullif(substring(sm.membership_number from '^[A-Z0-9]{2,6}-([0-9]+)CREATE OR REPLACE FUNCTION public.assign_sports_membership_number()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_prefix text;
  v_number bigint;
  v_slug text;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.membership_number IS DISTINCT FROM OLD.membership_number THEN
      RAISE EXCEPTION 'Membership number is system-managed and cannot be edited.' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  SELECT slug INTO v_slug FROM public.sports_tenants WHERE id = NEW.tenant_id;
  IF v_slug IS NULL THEN
    RAISE EXCEPTION 'Tenant not found for membership number generation.' USING ERRCODE = '23503';
  END IF;

  v_prefix := CASE WHEN v_slug = 'ilam-shooting' THEN 'ILS'
    ELSE upper(left(regexp_replace(v_slug, '[^a-zA-Z0-9]', '', 'g'), 4)) END;
  IF v_prefix IS NULL OR length(v_prefix) < 2 THEN
    RAISE EXCEPTION 'Tenant slug cannot produce a membership prefix.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.sports_membership_counters (tenant_id, prefix, last_value)
  VALUES (NEW.tenant_id, v_prefix, 1)
  ON CONFLICT (tenant_id) DO UPDATE
    SET last_value = public.sports_membership_counters.last_value + 1,
        updated_at = now()
  RETURNING prefix, last_value INTO v_prefix, v_number;

  NEW.membership_number := v_prefix || '-' || lpad(v_number::text, 6, '0');
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.assign_sports_membership_number() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS sports_members_assign_number_before_insert ON public.sports_members;
DROP TRIGGER IF EXISTS sports_members_protect_number_before_update ON public.sports_members;
CREATE TRIGGER sports_members_assign_number_before_insert
  BEFORE INSERT ON public.sports_members
  FOR EACH ROW EXECUTE FUNCTION public.assign_sports_membership_number();
CREATE TRIGGER sports_members_protect_number_before_update
  BEFORE UPDATE OF membership_number ON public.sports_members
  FOR EACH ROW EXECUTE FUNCTION public.assign_sports_membership_number();

COMMIT;
), '')::bigint), 0)
FROM public.sports_tenants t
LEFT JOIN public.sports_members sm ON sm.tenant_id = t.id
GROUP BY t.id, t.slug
ON CONFLICT (tenant_id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.assign_sports_membership_number()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_prefix text;
  v_number bigint;
  v_slug text;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.membership_number IS DISTINCT FROM OLD.membership_number THEN
      RAISE EXCEPTION 'Membership number is system-managed and cannot be edited.' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  SELECT slug INTO v_slug FROM public.sports_tenants WHERE id = NEW.tenant_id;
  IF v_slug IS NULL THEN
    RAISE EXCEPTION 'Tenant not found for membership number generation.' USING ERRCODE = '23503';
  END IF;

  v_prefix := CASE WHEN v_slug = 'ilam-shooting' THEN 'ILS'
    ELSE upper(left(regexp_replace(v_slug, '[^a-zA-Z0-9]', '', 'g'), 4)) END;
  IF v_prefix IS NULL OR length(v_prefix) < 2 THEN
    RAISE EXCEPTION 'Tenant slug cannot produce a membership prefix.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.sports_membership_counters (tenant_id, prefix, last_value)
  VALUES (NEW.tenant_id, v_prefix, 1)
  ON CONFLICT (tenant_id) DO UPDATE
    SET last_value = public.sports_membership_counters.last_value + 1,
        updated_at = now()
  RETURNING prefix, last_value INTO v_prefix, v_number;

  NEW.membership_number := v_prefix || '-' || lpad(v_number::text, 6, '0');
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.assign_sports_membership_number() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS sports_members_assign_number_before_insert ON public.sports_members;
DROP TRIGGER IF EXISTS sports_members_protect_number_before_update ON public.sports_members;
CREATE TRIGGER sports_members_assign_number_before_insert
  BEFORE INSERT ON public.sports_members
  FOR EACH ROW EXECUTE FUNCTION public.assign_sports_membership_number();
CREATE TRIGGER sports_members_protect_number_before_update
  BEFORE UPDATE OF membership_number ON public.sports_members
  FOR EACH ROW EXECUTE FUNCTION public.assign_sports_membership_number();

COMMIT;
