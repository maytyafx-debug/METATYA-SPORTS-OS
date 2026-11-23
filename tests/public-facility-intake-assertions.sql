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
 OR NOT has_table_privilege('authenticated','public.sports_public_facility_inquiries','UPDATE')
 THEN RAISE EXCEPTION 'manager inquiry table grants missing'; END IF;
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
