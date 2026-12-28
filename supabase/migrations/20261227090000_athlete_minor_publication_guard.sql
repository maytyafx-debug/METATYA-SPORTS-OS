-- Fail closed for public athlete profiles until a real guardian-verification
-- workflow exists. Client-supplied guardian flags are not evidence of consent.
BEGIN;

CREATE OR REPLACE FUNCTION public.enforce_minor_public_profile_guardian_gate()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_birth_date date;
BEGIN
  IF NEW.is_public IS NOT TRUE THEN
    RETURN NEW;
  END IF;

  SELECT p.birth_date
    INTO v_birth_date
  FROM public.sports_member_private p
  WHERE p.member_id = NEW.member_id;

  -- Unknown birth date is treated as unknown age and cannot be published.
  -- Minors remain private even if a manager submits guardian_* = true.
  IF v_birth_date IS NULL
     OR v_birth_date > (current_date - interval '18 years')::date THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = 'Public profile publication requires an adult member; minor guardian verification is not yet implemented';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_minor_public_profile_guardian_gate()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS sports_member_public_profiles_minor_guardian_gate
  ON public.sports_member_public_profiles;

CREATE TRIGGER sports_member_public_profiles_minor_guardian_gate
  BEFORE INSERT OR UPDATE ON public.sports_member_public_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_minor_public_profile_guardian_gate();

COMMIT;
