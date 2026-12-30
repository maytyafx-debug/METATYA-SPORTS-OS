-- Restore the audited member-edit contract on installations where the
-- application code was deployed without the member change_reason column.
-- Additive and idempotent: no member data is rewritten or deleted.
BEGIN;

ALTER TABLE public.sports_members
  ADD COLUMN IF NOT EXISTS change_reason text;

CREATE OR REPLACE FUNCTION private.enforce_sports_member_change_reason()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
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

REVOKE ALL ON FUNCTION private.enforce_sports_member_change_reason()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS sports_members_change_reason_guard ON public.sports_members;
CREATE TRIGGER sports_members_change_reason_guard
  BEFORE UPDATE ON public.sports_members
  FOR EACH ROW EXECUTE FUNCTION private.enforce_sports_member_change_reason();

GRANT UPDATE (change_reason) ON TABLE public.sports_members TO authenticated;

COMMIT;
