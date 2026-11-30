\set ON_ERROR_STOP on

-- Synthetic end-to-end registration test. Runs only in the isolated PostgreSQL replay DB.
INSERT INTO auth.users(id) VALUES
 ('10000000-0000-4000-8000-000000000013'),
 ('10000000-0000-4000-8000-000000000014')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.sports_tenant_memberships(tenant_id,user_id,role,status) VALUES
 ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000013','member','active'),
 ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000014','member','active')
ON CONFLICT (tenant_id,user_id) DO UPDATE SET role=EXCLUDED.role,status=EXCLUDED.status;

INSERT INTO public.sports_members(id,tenant_id,full_name,sport_type,status,membership_number,category)
VALUES ('40000000-0000-4000-8000-000000000032','10000000-0000-4000-8000-000000000001','Synthetic Athlete Two','volleyball','active','SYN-EVENT-002','adult')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.sports_member_accounts(tenant_id,member_id,user_id,linked_by)
VALUES
 ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000030','10000000-0000-4000-8000-000000000013','10000000-0000-4000-8000-000000000010'),
 ('10000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000032','10000000-0000-4000-8000-000000000014','10000000-0000-4000-8000-000000000010')
ON CONFLICT (tenant_id,user_id) DO NOTHING;

INSERT INTO public.sports_events(
 id,tenant_id,title,sport_type,event_date,location,status,is_public,published_at,published_by,
 registration_open,registration_deadline,max_participants
) VALUES (
 '40000000-0000-4000-8000-000000000001',
 '10000000-0000-4000-8000-000000000001',
 'Synthetic Capacity Test','volleyball','2099-01-01T12:00:00Z','Synthetic Venue','scheduled',true,
 now(),'10000000-0000-4000-8000-000000000010',true,'2098-12-31T12:00:00Z',1
) ON CONFLICT (id) DO NOTHING;

-- First athlete can submit; a second active request is rejected at capacity.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000013',false);
INSERT INTO public.sports_event_registrations(tenant_id,event_id,member_id,submitted_by,applicant_note)
VALUES ('10000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001',
        '10000000-0000-4000-8000-000000000030','10000000-0000-4000-8000-000000000013','Synthetic application');
DO $$
BEGIN
  BEGIN
    INSERT INTO public.sports_event_registrations(tenant_id,event_id,member_id,submitted_by)
    VALUES ('10000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001',
            '40000000-0000-4000-8000-000000000032','10000000-0000-4000-8000-000000000014');
    RAISE EXCEPTION 'event capacity limit was not enforced';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END $$;

-- The applicant can withdraw their own pending request; this releases capacity.
UPDATE public.sports_event_registrations
 SET status='withdrawn'
 WHERE event_id='40000000-0000-4000-8000-000000000001'
   AND submitted_by='10000000-0000-4000-8000-000000000013'
   AND status='submitted';
RESET ROLE;

-- The second athlete can now submit, and the tenant owner can approve it.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000014',false);
INSERT INTO public.sports_event_registrations(tenant_id,event_id,member_id,submitted_by)
VALUES ('10000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001',
        '40000000-0000-4000-8000-000000000032','10000000-0000-4000-8000-000000000014');
RESET ROLE;

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000010',false);
UPDATE public.sports_event_registrations
 SET status='approved',reviewed_by='10000000-0000-4000-8000-000000000010',decision_note='Synthetic approval'
 WHERE event_id='40000000-0000-4000-8000-000000000001'
   AND submitted_by='10000000-0000-4000-8000-000000000014'
   AND status='submitted';
RESET ROLE;

DO $$
DECLARE v_status text; v_reviewed_by uuid; v_reviewed_at timestamptz;
BEGIN
 SELECT status,reviewed_by,reviewed_at INTO v_status,v_reviewed_by,v_reviewed_at
 FROM public.sports_event_registrations
 WHERE event_id='40000000-0000-4000-8000-000000000001'
   AND submitted_by='10000000-0000-4000-8000-000000000014';
 IF v_status <> 'approved' OR v_reviewed_by <> '10000000-0000-4000-8000-000000000010' OR v_reviewed_at IS NULL THEN
   RAISE EXCEPTION 'manager approval or reviewer audit metadata missing';
 END IF;
END $$;

SET ROLE anon;
DO $$
DECLARE v_count bigint; v_capacity boolean;
BEGIN
 SELECT active_registrations,capacity_available INTO v_count,v_capacity
 FROM public.get_public_sports_registration_events('synthetic-tenant-one')
 WHERE event_id='40000000-0000-4000-8000-000000000001';
 IF v_count <> 1 OR v_capacity IS DISTINCT FROM false THEN
   RAISE EXCEPTION 'public registration listing returned incorrect capacity state';
 END IF;
END $$;
RESET ROLE;

DO $audit_assertions$
DECLARE v_withdrawals integer; v_approvals integer; v_force boolean;
BEGIN
 SELECT count(*) INTO v_withdrawals FROM public.sports_event_registration_audit
 WHERE registration_id IN (
   SELECT id FROM public.sports_event_registrations
   WHERE event_id='40000000-0000-4000-8000-000000000001'
     AND submitted_by='10000000-0000-4000-8000-000000000013'
 )
 AND actor_id='10000000-0000-4000-8000-000000000013'
 AND from_status='submitted' AND to_status='withdrawn';

 SELECT count(*) INTO v_approvals FROM public.sports_event_registration_audit
 WHERE registration_id IN (
   SELECT id FROM public.sports_event_registrations
   WHERE event_id='40000000-0000-4000-8000-000000000001'
     AND submitted_by='10000000-0000-4000-8000-000000000014'
 )
 AND actor_id='10000000-0000-4000-8000-000000000010'
 AND from_status='submitted' AND to_status='approved';
 IF v_withdrawals <> 1 OR v_approvals <> 1 THEN
   RAISE EXCEPTION 'append-only actor-attributed registration audit rows missing';
 END IF;
 SELECT relforcerowsecurity INTO v_force FROM pg_class
 WHERE oid='public.sports_event_registration_audit'::regclass;
 IF NOT coalesce(v_force,false)
 OR has_table_privilege('authenticated','public.sports_event_registration_audit','SELECT')
 OR has_table_privilege('anon','public.sports_event_registration_audit','SELECT')
 OR NOT has_table_privilege('service_role','public.sports_event_registration_audit','SELECT') THEN
   RAISE EXCEPTION 'registration audit access controls are incorrect';
 END IF;
END $audit_assertions$;

DO $grant_assertions$
BEGIN
 IF NOT has_function_privilege('anon','public.get_public_sports_registration_events(text)','EXECUTE')
 OR has_table_privilege('anon','public.sports_event_registrations','SELECT')
 OR has_table_privilege('anon','public.sports_event_registrations','INSERT')
 THEN RAISE EXCEPTION 'public registration RPC or private table grants are incorrect'; END IF;
 IF NOT (SELECT relforcerowsecurity FROM pg_class WHERE oid='public.sports_event_registrations'::regclass) THEN
   RAISE EXCEPTION 'event registrations FORCE RLS is missing';
 END IF;
END $grant_assertions$;

\echo 'Event registration tenant, capacity, withdrawal, approval, immutable audit and public RPC assertions passed.'
