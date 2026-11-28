-- Read-only acceptance assertions for specialist audit redaction and access isolation.
-- Run after 20261128170000_specialist_profile_audit_private_redaction.sql and
-- 20261128195000_specialist_private_column_acl_hardening.sql in disposable PostgreSQL 17.
-- This file performs no DDL or data mutation.
\set ON_ERROR_STOP on

DO $assert$
DECLARE
  v_definition text;
  v_trigger_count integer;
  v_role text;
BEGIN
  IF to_regprocedure('public.sports_specialist_profile_audit()') IS NULL THEN
    RAISE EXCEPTION 'specialist profile audit trigger function is missing';
  END IF;

  SELECT pg_get_functiondef('public.sports_specialist_profile_audit()'::regprocedure)
    INTO v_definition;

  IF position('to_jsonb(new) - ''phone'' - ''birth_date''' in v_definition) = 0
     OR position('to_jsonb(old) - ''phone'' - ''birth_date''' in v_definition) = 0
     OR position('private_fields_changed' in v_definition) = 0
     OR position('private_fields_present' in v_definition) = 0 THEN
    RAISE EXCEPTION 'specialist audit function does not redact private fields into metadata markers';
  END IF;

  SELECT count(*)
    INTO v_trigger_count
  FROM (VALUES
    ('sports_athlete_profiles', 'sports_athlete_profile_audit'),
    ('sports_coach_profiles', 'sports_coach_profile_audit'),
    ('sports_referee_profiles', 'sports_referee_profile_audit')
  ) expected(table_name, trigger_name)
  JOIN pg_class c ON c.relname = expected.table_name
  JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
  JOIN pg_trigger t ON t.tgrelid = c.oid
                   AND t.tgname = expected.trigger_name
                   AND NOT t.tgisinternal;

  IF v_trigger_count <> 3 THEN
    RAISE EXCEPTION 'expected all three specialist audit triggers; found %', v_trigger_count;
  END IF;

  FOREACH v_role IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF has_table_privilege(v_role, 'public.sports_specialist_profile_history', 'SELECT')
       OR has_column_privilege(v_role, 'public.sports_specialist_profile_history', 'old_data', 'SELECT')
       OR has_column_privilege(v_role, 'public.sports_specialist_profile_history', 'new_data', 'SELECT') THEN
      RAISE EXCEPTION 'role % can directly read potentially unredacted specialist history', v_role;
    END IF;
  END LOOP;

  IF EXISTS (
    SELECT 1 FROM public.sports_specialist_profile_history h
    WHERE coalesce(h.old_data, '{}'::jsonb) ?| ARRAY['phone','birth_date']
       OR coalesce(h.new_data, '{}'::jsonb) ?| ARRAY['phone','birth_date']
  ) THEN
    RAISE EXCEPTION 'historical specialist audit rows still contain private phone/birth_date keys';
  END IF;
END;
$assert$;
