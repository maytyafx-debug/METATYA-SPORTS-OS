\set ON_ERROR_STOP on

-- All fixtures are synthetic and run only inside the disposable PostgreSQL
-- service created by migration-replay.yml. No connected Supabase project is used.
INSERT INTO auth.users(id) VALUES
 ('10000000-0000-4000-8000-000000000032')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.sports_members(id,tenant_id,full_name,sport_type,status,membership_number,category)
VALUES ('10000000-0000-4000-8000-000000000032','10000000-0000-4000-8000-000000000001',
 'Synthetic Coach','volleyball','active','SYN-COACH','adult')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.sports_member_accounts(tenant_id,member_id,user_id,linked_by)
VALUES ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000032',
 '10000000-0000-4000-8000-000000000011','10000000-0000-4000-8000-000000000010')
ON CONFLICT (tenant_id,member_id) DO NOTHING;

INSERT INTO public.sports_coach_profiles(tenant_id,member_id,professional_status,specialty)
VALUES ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000032','active','synthetic-test')
ON CONFLICT (tenant_id,member_id) DO UPDATE SET professional_status='active';

INSERT INTO public.sports_teams(id,tenant_id,sport_catalogue_id,name,created_by)
SELECT '10000000-0000-4000-8000-000000000040','10000000-0000-4000-8000-000000000001',
 c.id,'Synthetic Coach Team','10000000-0000-4000-8000-000000000010'
FROM public.sports_catalogue c WHERE c.code='volleyball'
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.sports_teams(id,tenant_id,sport_catalogue_id,name,created_by)
SELECT '10000000-0000-4000-8000-000000000041','10000000-0000-4000-8000-000000000002',
 c.id,'Synthetic Other Tenant Team','10000000-0000-4000-8000-000000000020'
FROM public.sports_catalogue c WHERE c.code='volleyball'
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.sports_team_assignments(tenant_id,team_id,member_id,role,starts_on,status,assigned_by)
VALUES ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000040',
 '10000000-0000-4000-8000-000000000032','head_coach',current_date,'active',
 '10000000-0000-4000-8000-000000000010');

INSERT INTO public.sports_team_members(tenant_id,team_id,member_id,starts_on,status,assigned_by)
VALUES ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000040',
 '10000000-0000-4000-8000-000000000030',current_date,'active',
 '10000000-0000-4000-8000-000000000010');

INSERT INTO public.sports_teams(id,tenant_id,sport_catalogue_id,name,created_by)
SELECT '10000000-0000-4000-8000-000000000043','10000000-0000-4000-8000-000000000001',
 c.id,'Synthetic Unassigned Team','10000000-0000-4000-8000-000000000010'
FROM public.sports_catalogue c WHERE c.code='volleyball'
ON CONFLICT (id) DO NOTHING;

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000020',false);
INSERT INTO public.sports_training_sessions(id,tenant_id,title,sport_catalogue_id,coach_member_id,team_id,
 starts_at,ends_at,status,created_by)
SELECT '10000000-0000-4000-8000-000000000044','10000000-0000-4000-8000-000000000002',
 'Other Tenant Session',c.id,NULL,'10000000-0000-4000-8000-000000000041',
 now()+interval '2 days',now()+interval '3 days','planned',
 '10000000-0000-4000-8000-000000000020'
FROM public.sports_catalogue c WHERE c.code='volleyball';
RESET ROLE;

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000011',false);

DO $$
DECLARE n integer;
BEGIN
 SELECT count(*) INTO n FROM public.sports_team_members
 WHERE tenant_id='10000000-0000-4000-8000-000000000001'
   AND team_id='10000000-0000-4000-8000-000000000040';
 IF n<>1 THEN RAISE EXCEPTION 'assigned coach cannot read assigned team roster'; END IF;
 SELECT count(*) INTO n FROM public.sports_team_members
 WHERE tenant_id='10000000-0000-4000-8000-000000000002';
 IF n<>0 THEN RAISE EXCEPTION 'coach can read another tenant roster'; END IF;
 SELECT count(*) INTO n FROM public.sports_teams
 WHERE id='10000000-0000-4000-8000-000000000040';
 IF n<>1 THEN RAISE EXCEPTION 'coach cannot read assigned team'; END IF;
 SELECT count(*) INTO n FROM public.sports_teams
 WHERE id='10000000-0000-4000-8000-000000000041';
 IF n<>0 THEN RAISE EXCEPTION 'coach can read another tenant team'; END IF;
END $$;

INSERT INTO public.sports_training_sessions(id,tenant_id,title,sport_catalogue_id,coach_member_id,team_id,
 starts_at,ends_at,status,created_by)
SELECT '10000000-0000-4000-8000-000000000042','10000000-0000-4000-8000-000000000001',
 'Synthetic Coach Session',c.id,'10000000-0000-4000-8000-000000000032',
 '10000000-0000-4000-8000-000000000040',now()+interval '1 day',now()+interval '2 days',
 'planned','10000000-0000-4000-8000-000000000011'
FROM public.sports_catalogue c WHERE c.code='volleyball';

INSERT INTO public.sports_training_attendance(tenant_id,session_id,member_id,attendance_status,marked_by)
VALUES ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000042',
 '10000000-0000-4000-8000-000000000030','present','10000000-0000-4000-8000-000000000011');

UPDATE public.sports_training_attendance
SET attendance_status='late',note='synthetic edit',
    marked_by='10000000-0000-4000-8000-000000000011'
WHERE session_id='10000000-0000-4000-8000-000000000042'
  AND member_id='10000000-0000-4000-8000-000000000030';

DO $$
DECLARE n integer; v_status text;
BEGIN
 SELECT count(*),max(attendance_status) INTO n,v_status
 FROM public.sports_training_attendance
 WHERE session_id='10000000-0000-4000-8000-000000000042'
   AND member_id='10000000-0000-4000-8000-000000000030';
 IF n<>1 OR v_status<>'late' THEN RAISE EXCEPTION 'coach attendance create/update failed'; END IF;
END $$;

DO $$
BEGIN
 BEGIN
  INSERT INTO public.sports_training_sessions(tenant_id,title,sport_catalogue_id,coach_member_id,team_id,
    starts_at,ends_at,status,created_by)
  SELECT '10000000-0000-4000-8000-000000000001','Forbidden Other Team Session',c.id,
   '10000000-0000-4000-8000-000000000032','10000000-0000-4000-8000-000000000043',
   now()+interval '1 day',now()+interval '2 days','planned','10000000-0000-4000-8000-000000000011'
  FROM public.sports_catalogue c WHERE c.code='volleyball';
  RAISE EXCEPTION 'coach created a session outside assigned team';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END $$;

RESET ROLE;
\echo 'Coach workspace isolated RLS integration assertions passed.'
