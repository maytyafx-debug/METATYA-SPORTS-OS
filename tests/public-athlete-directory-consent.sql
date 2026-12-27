-- Isolated PostgreSQL assertions for the consent-gated public athlete directory.
DO $$
DECLARE
  v_public_definition text;
  v_county_definition text;
  v_public_security_definer boolean;
  v_county_security_definer boolean;
BEGIN
  SELECT pg_get_functiondef('public.get_public_sports_member_directory(text)'::regprocedure),
         p.prosecdef
    INTO v_public_definition,v_public_security_definer
  FROM pg_proc p
  WHERE p.oid='public.get_public_sports_member_directory(text)'::regprocedure;

  IF pg_get_function_result('public.get_public_sports_member_directory(text)'::regprocedure)
       <> 'TABLE(display_name text, sport_type text)' THEN
    RAISE EXCEPTION 'Public directory return schema must contain only display name and sport type';
  END IF;

  IF v_public_definition IS NULL
     OR v_public_definition NOT LIKE '%identity_review_status%'
     OR v_public_definition NOT LIKE '%membership_activated_at%'
     OR v_public_definition NOT LIKE '%has_active_member_media_consent%'
     OR v_public_definition NOT LIKE '%public_name%'
     OR v_public_definition NOT LIKE '%merged_into_member_id%'
     OR v_public_security_definer IS NOT TRUE THEN
    RAISE EXCEPTION 'Public athlete directory is missing one or more fail-closed eligibility gates';
  END IF;

  IF NOT has_function_privilege('anon','public.get_public_sports_member_directory(text)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.get_public_sports_member_directory(text)','EXECUTE') THEN
    RAISE EXCEPTION 'Public athlete directory RPC must be executable by anon and authenticated';
  END IF;

  SELECT pg_get_functiondef('public.list_sports_member_private_counties(uuid)'::regprocedure),
         p.prosecdef
    INTO v_county_definition,v_county_security_definer
  FROM pg_proc p
  WHERE p.oid='public.list_sports_member_private_counties(uuid)'::regprocedure;

  IF v_county_definition IS NULL
     OR v_county_definition NOT LIKE '%auth.uid()%'
     OR v_county_definition NOT LIKE '%owner%'
     OR v_county_definition NOT LIKE '%admin%'
     OR v_county_security_definer IS NOT TRUE THEN
    RAISE EXCEPTION 'Private county RPC is missing manager authorization';
  END IF;

  IF has_function_privilege('anon','public.list_sports_member_private_counties(uuid)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.list_sports_member_private_counties(uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'Private county RPC grants are not correctly restricted';
  END IF;
END;
$$;
