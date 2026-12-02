\set ON_ERROR_STOP on
DO $$
DECLARE v_force boolean;
BEGIN
 IF NOT EXISTS (
   SELECT 1 FROM information_schema.columns
   WHERE table_schema='public' AND table_name='sports_facilities'
     AND column_name='is_public' AND column_default='false'
 ) THEN RAISE EXCEPTION 'facility public flag missing or not private by default'; END IF;
 IF NOT EXISTS (
   SELECT 1 FROM information_schema.columns
   WHERE table_schema='public' AND table_name='sports_facilities'
     AND column_name='public_booking_enabled' AND column_default='false'
 ) THEN RAISE EXCEPTION 'facility public booking flag missing or not disabled by default'; END IF;
 SELECT relforcerowsecurity INTO v_force FROM pg_class
 WHERE oid='public.sports_public_facility_inquiries'::regclass;
 IF NOT coalesce(v_force,false) THEN RAISE EXCEPTION 'public facility inquiries FORCE RLS missing'; END IF;
 IF has_table_privilege('anon','public.sports_public_facility_inquiries','SELECT')
 OR has_table_privilege('anon','public.sports_public_facility_inquiries','INSERT')
 OR has_table_privilege('authenticated','public.sports_public_facility_inquiries','INSERT')
 OR has_table_privilege('authenticated','public.sports_public_facility_inquiries','DELETE')
 THEN RAISE EXCEPTION 'public facility inquiry table grants are too broad'; END IF;
 IF has_table_privilege('authenticated','public.sports_public_facility_inquiries','UPDATE') THEN RAISE EXCEPTION 'manager update grant must be column-scoped'; END IF;
 IF NOT has_column_privilege('authenticated','public.sports_public_facility_inquiries','status','UPDATE')
 OR NOT has_column_privilege('authenticated','public.sports_public_facility_inquiries','review_note','UPDATE')
 OR has_column_privilege('authenticated','public.sports_public_facility_inquiries','contact_phone','UPDATE')
 THEN RAISE EXCEPTION 'manager inquiry column grants are not least privilege'; END IF;
 IF has_table_privilege('anon','public.sports_public_facility_inquiry_decisions','SELECT')
 OR has_table_privilege('authenticated','public.sports_public_facility_inquiry_decisions','UPDATE')
 THEN RAISE EXCEPTION 'public inquiry audit history is exposed or mutable'; END IF;
 IF NOT has_table_privilege('service_role','public.sports_public_facility_inquiry_decisions','SELECT')
 THEN RAISE EXCEPTION 'service role audit read grant missing'; END IF;
 IF NOT has_table_privilege('authenticated','public.sports_public_facility_inquiries','SELECT')
 THEN RAISE EXCEPTION 'manager inquiry table read grant missing'; END IF;
 IF NOT has_function_privilege('authenticated','public.set_sports_facility_weekly_hours(uuid,jsonb)','EXECUTE')
 OR has_function_privilege('anon','public.set_sports_facility_weekly_hours(uuid,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'weekly hours RPC grants are incorrect'; END IF;
 IF has_table_privilege('anon','public.sports_facility_hours','SELECT')
 OR has_table_privilege('anon','public.sports_facility_blocks','SELECT')
 OR has_table_privilege('authenticated','public.sports_facility_block_audit','UPDATE')
 OR has_table_privilege('authenticated','public.sports_facility_block_audit','DELETE')
 OR has_column_privilege('authenticated','public.sports_facility_blocks','reason','UPDATE')
 OR has_column_privilege('authenticated','public.sports_facility_blocks','tenant_id','UPDATE')
 OR NOT has_column_privilege('authenticated','public.sports_facility_blocks','status','UPDATE')
 THEN RAISE EXCEPTION 'facility calendar privacy or audit grants are too broad'; END IF;
 IF NOT has_function_privilege('anon','public.list_public_sports_facilities(text)','EXECUTE')
 OR NOT has_function_privilege('anon','public.get_public_sports_facility_availability(uuid,timestamp with time zone,timestamp with time zone)','EXECUTE')
 OR NOT has_function_privilege('anon','public.submit_public_sports_facility_inquiry(text,uuid,text,text,text,timestamp with time zone,timestamp with time zone,integer,text,boolean)','EXECUTE')
 THEN RAISE EXCEPTION 'public facility RPC grants missing'; END IF;
END $$;

SET ROLE anon;
DO $$
DECLARE n integer;
BEGIN
 SELECT count(*) INTO n FROM public.list_public_sports_facilities('nonexistent-public-tenant');
 IF n<>0 THEN RAISE EXCEPTION 'unknown tenant returned public facilities'; END IF;
 BEGIN
   PERFORM 1 FROM public.sports_public_facility_inquiries;
   RAISE EXCEPTION 'anonymous role read private public-facility inquiry records';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END $$;
RESET ROLE;
\echo 'Public facility publication gates, privacy grants and RPC checks passed.'

-- Exercise the publication RPCs and append-only review audit against the synthetic
-- facility and approved booking created by the preceding security assertions.
UPDATE public.sports_facilities
 SET is_public=true, public_booking_enabled=true
 WHERE id='30000000-0000-4000-8000-000000000002'
   AND tenant_id='10000000-0000-4000-8000-000000000001';

INSERT INTO public.sports_public_facility_inquiries(
 id,tenant_id,facility_id,applicant_name,contact_phone,requested_starts_at,requested_ends_at,
 attendee_count,purpose,privacy_consent,contact_fingerprint
) VALUES(
 '30000000-0000-4000-8000-000000000004',
 '10000000-0000-4000-8000-000000000001',
 '30000000-0000-4000-8000-000000000002',
 'Synthetic Public Facility Applicant','+10000000099',
 '2099-01-01T12:00:00Z','2099-01-01T13:00:00Z',12,'Synthetic request',true,'synthetic-public-inquiry'
);

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000010',false);
UPDATE public.sports_public_facility_inquiries
 SET status='accepted_for_followup',review_note='Synthetic review',
     reviewed_by='10000000-0000-4000-8000-000000000010',reviewed_at=now()
 WHERE id='30000000-0000-4000-8000-000000000004'
   AND tenant_id='10000000-0000-4000-8000-000000000001';
RESET ROLE;

DO $$
DECLARE n integer;
BEGIN
 SELECT count(*) INTO n FROM public.sports_public_facility_inquiry_decisions
 WHERE inquiry_id='30000000-0000-4000-8000-000000000004'
   AND from_status='pending' AND to_status='accepted_for_followup'
   AND actor_id='10000000-0000-4000-8000-000000000010';
 IF n<>1 THEN RAISE EXCEPTION 'public facility inquiry decision audit missing or incorrect'; END IF;
END $$;

SET ROLE anon;
DO $$
DECLARE n integer;
BEGIN
 SELECT count(*) INTO n FROM public.list_public_sports_facilities('synthetic-tenant-one')
 WHERE id='30000000-0000-4000-8000-000000000002';
 IF n<>1 THEN RAISE EXCEPTION 'explicitly published facility missing from public RPC'; END IF;
 SELECT count(*) INTO n FROM public.get_public_sports_facility_availability(
  '30000000-0000-4000-8000-000000000002','2099-01-01T09:00:00Z','2099-01-01T12:00:00Z'
 );
 IF n<>1 THEN RAISE EXCEPTION 'public availability did not expose only approved booking interval'; END IF;
END $$;
RESET ROLE;
\echo 'Public facility publication, availability, inquiry review and audit assertions passed.'

-- Weekly hours and maintenance windows: manager writes, approvals enforce them,
-- public users see only busy intervals and never private block reasons.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000010',false);
SELECT public.set_sports_facility_weekly_hours(
 '30000000-0000-4000-8000-000000000002',
 '[
  {"day_of_week":0,"is_closed":true},
  {"day_of_week":1,"is_closed":false,"opens_at":"09:00","closes_at":"18:00"},
  {"day_of_week":2,"is_closed":false,"opens_at":"09:00","closes_at":"18:00"},
  {"day_of_week":3,"is_closed":false,"opens_at":"09:00","closes_at":"18:00"},
  {"day_of_week":4,"is_closed":false,"opens_at":"09:00","closes_at":"18:00"},
  {"day_of_week":5,"is_closed":false,"opens_at":"09:00","closes_at":"18:00"},
  {"day_of_week":6,"is_closed":false,"opens_at":"09:00","closes_at":"18:00"}
 ]'::jsonb
);
INSERT INTO public.sports_facility_blocks(
 id,tenant_id,facility_id,block_type,starts_at,ends_at,reason,created_by,status
) VALUES (
 '30000000-0000-4000-8000-000000000005',
 '10000000-0000-4000-8000-000000000001',
 '30000000-0000-4000-8000-000000000002',
 'maintenance','2099-01-01T11:30:00Z','2099-01-01T12:00:00Z',
 'Synthetic private maintenance note','10000000-0000-4000-8000-000000000010','active'
);
RESET ROLE;

INSERT INTO public.sports_facility_bookings(
 id,tenant_id,facility_id,requested_by,title,starts_at,ends_at,status
) VALUES (
 '30000000-0000-4000-8000-000000000006',
 '10000000-0000-4000-8000-000000000001',
 '30000000-0000-4000-8000-000000000002',
 '10000000-0000-4000-8000-000000000010',
 'Synthetic Outside Hours','2099-01-01T19:00:00Z','2099-01-01T20:00:00Z','pending'
);
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000010',false);
DO $$
BEGIN
 BEGIN
  UPDATE public.sports_facility_bookings SET status='approved'
   WHERE id='30000000-0000-4000-8000-000000000006';
  RAISE EXCEPTION 'booking outside operating hours was approved';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
END $$;
RESET ROLE;

DO $$
DECLARE n integer;
BEGIN
 SELECT count(*) INTO n FROM public.sports_facility_block_audit
 WHERE block_id='30000000-0000-4000-8000-000000000005'
   AND to_status='active' AND actor_id='10000000-0000-4000-8000-000000000010';
 IF n<>1 THEN RAISE EXCEPTION 'facility block audit missing'; END IF;
 BEGIN
  INSERT INTO public.sports_facility_blocks(
   tenant_id,facility_id,block_type,starts_at,ends_at,reason,status
  ) VALUES(
   '10000000-0000-4000-8000-000000000001',
   '30000000-0000-4000-8000-000000000002',
   'closure','2099-01-01T10:30:00Z','2099-01-01T11:30:00Z','Overlaps confirmed booking','active'
  );
  RAISE EXCEPTION 'block overlapping approved booking was accepted';
 EXCEPTION WHEN exclusion_violation THEN NULL;
 END;
END $$;

SET ROLE anon;
DO $$
DECLARE n integer;
BEGIN
 SELECT count(*) INTO n FROM public.get_public_sports_facility_availability(
  '30000000-0000-4000-8000-000000000002','2099-01-01T09:00:00Z','2099-01-01T12:00:00Z'
 );
 IF n<>2 THEN RAISE EXCEPTION 'public availability must include approved bookings and active blocks only'; END IF;
 BEGIN
  PERFORM 1 FROM public.sports_facility_blocks;
  RAISE EXCEPTION 'anonymous user read private facility block details';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 BEGIN
  PERFORM 1 FROM public.sports_facility_hours;
  RAISE EXCEPTION 'anonymous user read internal facility hours table directly';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END $$;
RESET ROLE;
\echo 'Facility hours, maintenance blocks, approval guards, public busy intervals and audit assertions passed.'

-- A published facility's calendar is still private when its tenant is suspended,
-- and facilities without public booking enabled expose no public availability.
INSERT INTO public.sports_facilities(id,tenant_id,name,facility_type,created_by,is_public,public_booking_enabled)
VALUES(
 '30000000-0000-4000-8000-000000000007',
 '10000000-0000-4000-8000-000000000002',
 'Synthetic Suspended Tenant Facility','sports_hall',
 '10000000-0000-4000-8000-000000000020',true,true
);
INSERT INTO public.sports_facility_bookings(
 id,tenant_id,facility_id,requested_by,title,starts_at,ends_at,status
) VALUES(
 '30000000-0000-4000-8000-000000000008',
 '10000000-0000-4000-8000-000000000002',
 '30000000-0000-4000-8000-000000000007',
 '10000000-0000-4000-8000-000000000020',
 'Synthetic Suspended Tenant Booking','2099-01-01T10:00:00Z','2099-01-01T11:00:00Z','approved'
);
UPDATE public.sports_tenants SET status='suspended'
WHERE id='10000000-0000-4000-8000-000000000002';
SET ROLE anon;
DO $$
DECLARE n integer;
BEGIN
 SELECT count(*) INTO n FROM public.list_public_sports_facilities('synthetic-tenant-two');
 IF n<>0 THEN RAISE EXCEPTION 'suspended tenant facilities appeared in public catalogue'; END IF;
 SELECT count(*) INTO n FROM public.get_public_sports_facility_availability(
  '30000000-0000-4000-8000-000000000007','2099-01-01T09:00:00Z','2099-01-01T12:00:00Z'
 );
 IF n<>0 THEN RAISE EXCEPTION 'suspended tenant availability leaked through direct facility UUID'; END IF;
END $$;
RESET ROLE;
UPDATE public.sports_tenants SET status='active'
WHERE id='10000000-0000-4000-8000-000000000002';
UPDATE public.sports_facilities SET public_booking_enabled=false
WHERE id='30000000-0000-4000-8000-000000000002';
SET ROLE anon;
DO $$
DECLARE n integer;
BEGIN
 SELECT count(*) INTO n FROM public.get_public_sports_facility_availability(
  '30000000-0000-4000-8000-000000000002','2099-01-01T09:00:00Z','2099-01-01T12:00:00Z'
 );
 IF n<>0 THEN RAISE EXCEPTION 'disabled public booking facility exposed availability'; END IF;
END $$;
RESET ROLE;
UPDATE public.sports_facilities SET public_booking_enabled=true
WHERE id='30000000-0000-4000-8000-000000000002';
\echo 'Suspended-tenant and disabled-public-booking availability privacy assertions passed.'
