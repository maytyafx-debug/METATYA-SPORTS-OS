\set ON_ERROR_STOP on
BEGIN;

DO $$
BEGIN
  IF NOT has_function_privilege('anon','public.get_public_sports_announcement_detail(text,uuid)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.get_public_sports_announcement_detail(text,uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'public announcement detail RPC execution grants are missing';
  END IF;
  IF has_table_privilege('anon','public.sports_public_announcements','SELECT') THEN
    RAISE EXCEPTION 'anonymous users can directly read announcement records';
  END IF;
END;
$$;

INSERT INTO public.sports_public_announcements(
  id,tenant_id,title,summary,body,category,is_public,published_at,starts_at,expires_at
) VALUES
(
  '50000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000001',
  'Synthetic public article','Public summary','Full public article body','news',
  true,now(),now()-interval '1 day',now()+interval '1 day'
),
(
  '50000000-0000-4000-8000-000000000002',
  '10000000-0000-4000-8000-000000000001',
  'Synthetic private draft','Private summary','Private draft body','notice',
  false,NULL,NULL,NULL
),
(
  '50000000-0000-4000-8000-000000000003',
  '10000000-0000-4000-8000-000000000001',
  'Synthetic expired article','Expired summary','Expired body','news',
  true,now()-interval '2 days',now()-interval '3 days',now()-interval '1 day'
);

SET ROLE anon;
DO $$
DECLARE v_body text; v_count integer;
BEGIN
  SELECT body INTO v_body
  FROM public.get_public_sports_announcement_detail(
    'synthetic-tenant-one','50000000-0000-4000-8000-000000000001'
  );
  IF v_body IS DISTINCT FROM 'Full public article body' THEN
    RAISE EXCEPTION 'published article detail was not returned';
  END IF;

  SELECT count(*) INTO v_count
  FROM public.get_public_sports_announcement_detail(
    'synthetic-tenant-one','50000000-0000-4000-8000-000000000002'
  );
  IF v_count <> 0 THEN RAISE EXCEPTION 'private draft leaked through public detail RPC'; END IF;

  SELECT count(*) INTO v_count
  FROM public.get_public_sports_announcement_detail(
    'synthetic-tenant-one','50000000-0000-4000-8000-000000000003'
  );
  IF v_count <> 0 THEN RAISE EXCEPTION 'expired article leaked through public detail RPC'; END IF;

  SELECT count(*) INTO v_count
  FROM public.get_public_sports_announcement_detail(
    'synthetic-tenant-two','50000000-0000-4000-8000-000000000001'
  );
  IF v_count <> 0 THEN RAISE EXCEPTION 'article leaked across tenant boundary'; END IF;
END;
$$;
RESET ROLE;

ROLLBACK;
\echo 'Public announcement article detail visibility and tenant isolation assertions passed.'
