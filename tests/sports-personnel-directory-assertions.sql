\set ON_ERROR_STOP on

DO $$
DECLARE
  v_table text;
  v_force boolean;
  v_trigger_count integer;
BEGIN
  FOREACH v_table IN ARRAY ARRAY['sports_coaches','sports_referees','sports_personnel_history'] LOOP
    IF NOT EXISTS (SELECT 1 FROM information_schema.tables
      WHERE table_schema='public' AND table_name=v_table) THEN
      RAISE EXCEPTION 'personnel directory table is missing: %', v_table;
    END IF;
    SELECT relforcerowsecurity INTO v_force FROM pg_class
      WHERE oid=format('public.%I',v_table)::regclass;
    IF NOT coalesce(v_force,false) THEN
      RAISE EXCEPTION 'FORCE RLS is missing on %', v_table;
    END IF;
  END LOOP;

  FOREACH v_table IN ARRAY ARRAY['sports_coaches','sports_referees'] LOOP
    IF NOT has_table_privilege('authenticated',format('public.%I',v_table),'SELECT')
       OR has_table_privilege('authenticated',format('public.%I',v_table),'INSERT')
       OR has_table_privilege('authenticated',format('public.%I',v_table),'UPDATE') THEN
      RAISE EXCEPTION 'authenticated directory table-level grants are too broad or incomplete on %', v_table;
    END IF;
    IF has_table_privilege('authenticated',format('public.%I',v_table),'DELETE')
       OR has_table_privilege('anon',format('public.%I',v_table),'SELECT')
       OR has_table_privilege('anon',format('public.%I',v_table),'INSERT') THEN
      RAISE EXCEPTION 'directory grants are too broad on %', v_table;
    END IF;
    IF NOT has_column_privilege('authenticated',format('public.%I',v_table),'full_name','INSERT')
       OR has_column_privilege('authenticated',format('public.%I',v_table),'status','INSERT')
       OR NOT has_column_privilege('authenticated',format('public.%I',v_table),'full_name','UPDATE')
       OR NOT has_column_privilege('authenticated',format('public.%I',v_table),'status','UPDATE')
       OR has_column_privilege('authenticated',format('public.%I',v_table),'tenant_id','UPDATE')
       OR has_column_privilege('authenticated',format('public.%I',v_table),'id','UPDATE') THEN
      RAISE EXCEPTION 'directory column-level grants do not protect identity, tenant, or lifecycle fields on %', v_table;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename=v_table AND cmd='SELECT' AND policyname LIKE '%tenant_select')
       OR NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename=v_table AND cmd='INSERT' AND policyname LIKE '%tenant_insert')
       OR NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename=v_table AND cmd='UPDATE' AND policyname LIKE '%tenant_update')
       OR EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename=v_table AND cmd='DELETE') THEN
      RAISE EXCEPTION 'tenant-scoped CRUD RLS or no-delete policy is incomplete on %', v_table;
    END IF;
  END LOOP;

  IF has_table_privilege('authenticated','public.sports_personnel_history','INSERT')
     OR has_table_privilege('authenticated','public.sports_personnel_history','UPDATE')
     OR has_table_privilege('authenticated','public.sports_personnel_history','DELETE')
     OR has_table_privilege('anon','public.sports_personnel_history','SELECT') THEN
    RAISE EXCEPTION 'personnel audit grants are too broad';
  END IF;
  IF NOT has_table_privilege('authenticated','public.sports_personnel_history','SELECT')
     OR NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='sports_personnel_history' AND policyname='sports_personnel_history_select_manager' AND cmd='SELECT')
     OR NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='sports_personnel_history' AND policyname='sports_personnel_history_trigger_insert' AND cmd='INSERT' AND 'postgres'=ANY(roles)) THEN
    RAISE EXCEPTION 'personnel audit SELECT/definer-only INSERT controls are incomplete';
  END IF;

  FOREACH v_table IN ARRAY ARRAY['sports_coaches','sports_referees'] LOOP
    SELECT count(*) INTO v_trigger_count FROM pg_trigger
      WHERE tgrelid=format('public.%I',v_table)::regclass AND NOT tgisinternal
        AND tgname IN (
          replace(v_table,'sports_','sports_') || '_change_reason_guard',
          replace(v_table,'sports_','sports_') || '_touch_updated_at',
          replace(v_table,'sports_','sports_') || '_history'
        );
  IF v_trigger_count <> 3 THEN RAISE EXCEPTION 'lifecycle/audit triggers are incomplete on %', v_table; END IF;
  END LOOP;

  IF position('has_active_tenant_role' IN pg_get_functiondef('private.enforce_sports_personnel_change_reason()'::regprocedure)) = 0
     OR position('owner' IN pg_get_functiondef('private.enforce_sports_personnel_change_reason()'::regprocedure)) = 0
     OR position('admin' IN pg_get_functiondef('private.enforce_sports_personnel_change_reason()'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'personnel archive/restore authorization is not enforced by the database';
  END IF;

  SELECT count(*) INTO v_trigger_count FROM pg_trigger
    WHERE tgrelid='public.sports_personnel_history'::regclass
      AND tgname='sports_personnel_history_immutable' AND NOT tgisinternal;
  IF v_trigger_count <> 1 THEN RAISE EXCEPTION 'personnel audit append-only trigger is missing'; END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.sports_coaches'::regclass AND conname='sports_coaches_status_check')
     OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.sports_referees'::regclass AND conname='sports_referees_status_check') THEN
    RAISE EXCEPTION 'active/inactive lifecycle checks are missing';
  END IF;
END $$;

-- Exercise actual tenant policies and lifecycle guards with the replay fixtures.
INSERT INTO auth.users(id) VALUES ('40000000-0000-4000-8000-000000000060');
INSERT INTO public.sports_tenant_memberships(tenant_id,user_id,role,status)
VALUES ('10000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000060','staff','active');

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000010',false);
INSERT INTO public.sports_coaches(tenant_id,full_name,sport_type,credential_level)
VALUES ('10000000-0000-4000-8000-000000000001','Synthetic Directory Coach','volleyball','Level 2');
INSERT INTO public.sports_referees(tenant_id,full_name,sport_type,credential_level)
VALUES ('10000000-0000-4000-8000-000000000001','Synthetic Directory Referee','volleyball','National');
RESET ROLE;

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000060',false);
DO $$
DECLARE v_count integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.sports_coaches
    WHERE full_name='Synthetic Directory Coach';
  IF v_count<>1 THEN RAISE EXCEPTION 'staff cannot read its tenant coach directory'; END IF;
  SELECT count(*) INTO v_count FROM public.sports_referees
    WHERE full_name='Synthetic Directory Referee';
  IF v_count<>1 THEN RAISE EXCEPTION 'staff cannot read its tenant referee directory'; END IF;
  UPDATE public.sports_coaches SET full_name='Synthetic Staff Edited Coach',
    change_reason='staff profile update'
    WHERE full_name='Synthetic Directory Coach';
  BEGIN
    UPDATE public.sports_coaches SET status='inactive', change_reason='staff archive attempt'
      WHERE full_name='Synthetic Staff Edited Coach';
    RAISE EXCEPTION 'staff status update should be denied';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  SELECT count(*) INTO v_count FROM public.sports_personnel_history;
  IF v_count<>0 THEN RAISE EXCEPTION 'staff can read manager-only personnel history'; END IF;
END $$;
RESET ROLE;

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000012',false);
DO $$
DECLARE v_count integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.sports_coaches;
  IF v_count<>0 THEN RAISE EXCEPTION 'referee can read the coach directory'; END IF;
  SELECT count(*) INTO v_count FROM public.sports_referees;
  IF v_count<>0 THEN RAISE EXCEPTION 'referee can read the referee directory'; END IF;
END $$;
RESET ROLE;

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000020',false);
DO $$
DECLARE v_count integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.sports_coaches
    WHERE full_name='Synthetic Staff Edited Coach';
  IF v_count<>0 THEN RAISE EXCEPTION 'cross-tenant owner can read another tenant directory'; END IF;
END $$;
RESET ROLE;

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000010',false);
UPDATE public.sports_coaches SET status='inactive', change_reason='owner archive test'
  WHERE full_name='Synthetic Staff Edited Coach';
UPDATE public.sports_coaches SET status='active', change_reason='owner restore test'
  WHERE full_name='Synthetic Staff Edited Coach';
DO $$
DECLARE v_count integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.sports_personnel_history h
    JOIN public.sports_coaches c ON c.id=h.record_id
    WHERE c.full_name='Synthetic Staff Edited Coach'
      AND h.personnel_type='coach'
      AND h.action IN ('created','updated','archived','restored');
  IF v_count<>4 THEN RAISE EXCEPTION 'coach create/update/archive/restore history is incomplete'; END IF;
  BEGIN
    UPDATE public.sports_personnel_history SET reason='forged history';
    RAISE EXCEPTION 'personnel history update should be denied';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
RESET ROLE;

\echo 'Sports personnel directory RLS and audit assertions passed.'
