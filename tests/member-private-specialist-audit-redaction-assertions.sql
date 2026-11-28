-- Read-only acceptance assertions for specialist audit redaction.
-- Run after 20261128170000_specialist_profile_audit_private_redaction.sql
-- in a disposable PostgreSQL 17 database. No DDL or data mutation is performed.
\set ON_ERROR_STOP on

DO $assert$
DECLARE
  v_definition text;
BEGIN
  IF to_regprocedure('public.sports_specialist_profile_audit()') IS NULL THEN
    RAISE EXCEPTION 'specialist profile audit trigger function is missing';
  END IF;

  SELECT pg_get_functiondef('public.sports_specialist_profile_audit()'::regprocedure)
    INTO v_definition;

  IF position('phone' in v_definition) = 0
     OR position('birth_date' in v_definition) = 0
     OR position('private_fields_changed' in v_definition) = 0
     OR position('private_fields_present' in v_definition) = 0 THEN
    RAISE EXCEPTION 'specialist audit function does not implement private-field redaction markers';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger t
    JOIN pg_class c ON c.oid=t.tgrelid
    JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public'
      AND c.relname IN ('sports_athlete_profiles','sports_coach_profiles','sports_referee_profiles')
      AND t.tgname IN ('sports_athlete_profile_audit','sports_coach_profile_audit','sports_referee_profile_audit')
      AND NOT t.tgisinternal
  ) THEN
    RAISE EXCEPTION 'specialist audit triggers are missing';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.sports_specialist_profile_history h
    WHERE coalesce(h.old_data, '{}'::jsonb) ?| ARRAY['phone','birth_date']
       OR coalesce(h.new_data, '{}'::jsonb) ?| ARRAY['phone','birth_date']
  ) THEN
    RAISE EXCEPTION 'historical specialist audit rows still contain private phone/birth_date keys';
  END IF;
END;
$assert$;
