\set ON_ERROR_STOP on

DO $$
DECLARE
  v_force boolean;
  v_def text;
  v_constraint text;
  v_trigger_count integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='sports_results'
      AND column_name='status' AND column_default LIKE '%active%')
  THEN RAISE EXCEPTION 'sports_results active status default is missing'; END IF;

  FOREACH v_constraint IN ARRAY ARRAY[
    'sports_results_status_check'
  ] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
      WHERE conrelid='public.sports_results'::regclass AND conname=v_constraint)
    THEN RAISE EXCEPTION 'missing result lifecycle constraint: %', v_constraint; END IF;
  END LOOP;

  FOREACH v_constraint IN ARRAY ARRAY[
    'sports_members.change_reason','sports_events.change_reason',
    'sports_results.change_reason','sports_results.voided_at',
    'sports_results.voided_by','sports_results.void_reason'
  ] LOOP
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_schema='public'
        AND table_name=split_part(v_constraint,'.',1)
        AND column_name=split_part(v_constraint,'.',2))
    THEN RAISE EXCEPTION 'missing lifecycle column: %', v_constraint; END IF;
  END LOOP;

  IF NOT EXISTS (SELECT 1 FROM information_schema.tables
    WHERE table_schema='public' AND table_name='sports_record_history')
  THEN RAISE EXCEPTION 'sports_record_history table is missing'; END IF;
  SELECT relforcerowsecurity INTO v_force FROM pg_class
    WHERE oid='public.sports_record_history'::regclass;
  IF NOT coalesce(v_force,false) THEN RAISE EXCEPTION 'record history FORCE RLS is missing'; END IF;

  SELECT count(*) INTO v_trigger_count FROM pg_trigger
    WHERE tgrelid='public.sports_record_history'::regclass
      AND tgname='sports_record_history_immutable' AND NOT tgisinternal;
  IF v_trigger_count <> 1 THEN RAISE EXCEPTION 'append-only history trigger is missing'; END IF;

  IF has_table_privilege('authenticated','public.sports_record_history','INSERT')
     OR has_table_privilege('authenticated','public.sports_record_history','UPDATE')
     OR has_table_privilege('authenticated','public.sports_record_history','DELETE')
     OR has_table_privilege('anon','public.sports_record_history','SELECT')
     OR has_table_privilege('anon','public.sports_record_history','INSERT')
  THEN RAISE EXCEPTION 'record history grants are too broad'; END IF;
  IF NOT has_table_privilege('authenticated','public.sports_record_history','SELECT')
  THEN RAISE EXCEPTION 'authenticated history SELECT grant is missing'; END IF;

  IF has_table_privilege('authenticated','public.sports_members','DELETE')
     OR has_table_privilege('authenticated','public.sports_events','DELETE')
     OR has_table_privilege('authenticated','public.sports_results','DELETE')
  THEN RAISE EXCEPTION 'client hard DELETE remains available'; END IF;

  IF has_table_privilege('authenticated','public.sports_members','INSERT')
     OR has_table_privilege('authenticated','public.sports_events','INSERT')
     OR has_table_privilege('authenticated','public.sports_results','INSERT')
     OR has_table_privilege('authenticated','public.sports_members','UPDATE')
     OR has_table_privilege('authenticated','public.sports_events','UPDATE')
     OR has_table_privilege('authenticated','public.sports_results','UPDATE')
  THEN RAISE EXCEPTION 'broad table-level INSERT/UPDATE grants remain'; END IF;
  IF NOT has_column_privilege('authenticated','public.sports_members','full_name','INSERT')
     OR NOT has_column_privilege('authenticated','public.sports_members','status','INSERT')
     OR has_column_privilege('authenticated','public.sports_members','tenant_id','UPDATE')
     OR NOT has_column_privilege('authenticated','public.sports_members','change_reason','UPDATE')
     OR has_column_privilege('authenticated','public.sports_events','status','INSERT')
     OR NOT has_column_privilege('authenticated','public.sports_events','title','UPDATE')
     OR has_column_privilege('authenticated','public.sports_events','tenant_id','UPDATE')
     OR NOT has_column_privilege('authenticated','public.sports_results','score','UPDATE')
     OR has_column_privilege('authenticated','public.sports_results','voided_at','UPDATE')
     OR has_column_privilege('authenticated','public.sports_results','status','INSERT')
  THEN RAISE EXCEPTION 'column-level sports record write grants are not least-privilege: member_full_name_insert=%, member_status_insert=%, member_tenant_update=%, member_change_reason_update=%, event_status_insert=%, event_title_update=%, event_tenant_update=%, result_score_update=%, result_voided_at_update=%, result_status_insert=%',
    has_column_privilege('authenticated','public.sports_members','full_name','INSERT'),
    has_column_privilege('authenticated','public.sports_members','status','INSERT'),
    has_column_privilege('authenticated','public.sports_members','tenant_id','UPDATE'),
    has_column_privilege('authenticated','public.sports_members','change_reason','UPDATE'),
    has_column_privilege('authenticated','public.sports_events','status','INSERT'),
    has_column_privilege('authenticated','public.sports_events','title','UPDATE'),
    has_column_privilege('authenticated','public.sports_events','tenant_id','UPDATE'),
    has_column_privilege('authenticated','public.sports_results','score','UPDATE'),
    has_column_privilege('authenticated','public.sports_results','voided_at','UPDATE'),
    has_column_privilege('authenticated','public.sports_results','status','INSERT');
  END IF;

  FOREACH v_constraint IN ARRAY ARRAY[
    'sports_members','sports_events','sports_results'
  ] LOOP
    SELECT relforcerowsecurity INTO v_force FROM pg_class
      WHERE oid=format('public.%I',v_constraint)::regclass;
    IF NOT coalesce(v_force,false) THEN
      RAISE EXCEPTION 'FORCE RLS missing on %', v_constraint;
    END IF;
  END LOOP;

  SELECT pg_get_functiondef('public.get_public_sports_feed(text)'::regprocedure)
    INTO v_def;
  IF position('e.status <> ''cancelled''' IN v_def) = 0
     OR position('r.status = ''active''' IN v_def) = 0
  THEN RAISE EXCEPTION 'public feed does not exclude cancelled events and voided results'; END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='sports_record_history'
      AND policyname='sports_record_history_select_manager'
      AND cmd='SELECT')
  THEN RAISE EXCEPTION 'manager-only history SELECT policy is missing'; END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='sports_record_history'
      AND policyname='sports_record_history_trigger_insert'
      AND cmd='INSERT' AND 'postgres'=ANY(roles))
  THEN RAISE EXCEPTION 'definer-only audit INSERT policy is missing'; END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='sports_events'
      AND policyname='sports_events_select_tenant' AND cmd='SELECT')
     OR NOT EXISTS (SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='sports_results'
      AND policyname='sports_results_select_tenant' AND cmd='SELECT')
  THEN RAISE EXCEPTION 'tenant-scoped event/result SELECT RLS policies are missing'; END IF;
END $$;

DO $$
DECLARE
  v_trigger_count integer;
  v_def text;
BEGIN
  SELECT count(*) INTO v_trigger_count FROM pg_trigger
    WHERE tgrelid='public.sports_events'::regclass
      AND tgname IN ('sports_events_lifecycle_guard','sports_events_record_history')
      AND NOT tgisinternal;
  IF v_trigger_count <> 2 THEN RAISE EXCEPTION 'event lifecycle/audit triggers are incomplete'; END IF;

  SELECT count(*) INTO v_trigger_count FROM pg_trigger
    WHERE tgrelid='public.sports_results'::regclass
      AND tgname IN ('sports_results_lifecycle_guard','sports_results_record_history')
      AND NOT tgisinternal;
  IF v_trigger_count <> 2 THEN RAISE EXCEPTION 'result lifecycle/audit triggers are incomplete'; END IF;

  SELECT count(*) INTO v_trigger_count FROM pg_trigger
    WHERE tgrelid='public.sports_members'::regclass
      AND tgname='sports_members_change_reason_guard' AND NOT tgisinternal;
  IF v_trigger_count <> 1 THEN RAISE EXCEPTION 'member change-reason trigger is missing'; END IF;

  SELECT pg_get_functiondef('private.enforce_sports_record_lifecycle()'::regprocedure)
    INTO v_def;
  IF position('has_active_tenant_role' IN v_def) = 0
     OR position('ARRAY[''owner'']' IN v_def) = 0
  THEN RAISE EXCEPTION 'result voiding is not restricted to the tenant owner'; END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_proc
    WHERE pronamespace='private'::regnamespace
      AND proname='capture_sports_record_history')
  THEN RAISE EXCEPTION 'SECURITY DEFINER record history trigger function is missing'; END IF;
END $$;

\echo 'Sports record lifecycle and append-only audit assertions passed.'
