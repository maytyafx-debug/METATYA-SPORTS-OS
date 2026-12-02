\set ON_ERROR_STOP on
BEGIN;

-- The legacy generic ledger remains separate from the new dues module; verify only baseline integrity.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.finance_ledger'::regclass AND conname='finance_ledger_type_nonblank_check')
     OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.finance_ledger'::regclass AND conname='finance_ledger_amount_present_check')
     OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.finance_ledger'::regclass AND conname='finance_ledger_currency_nonblank_check') THEN
    RAISE EXCEPTION 'finance ledger baseline validation constraints are missing';
  END IF;

  BEGIN
    INSERT INTO public.finance_ledger(type,amount,currency) VALUES ('   ',100,'IRR');
    RAISE EXCEPTION 'blank finance ledger type was accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.finance_ledger(type,amount,currency) VALUES ('test',NULL,'IRR');
    RAISE EXCEPTION 'null finance ledger amount was accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.finance_ledger(type,amount,currency) VALUES ('test',100,'   ');
    RAISE EXCEPTION 'blank finance ledger currency was accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  INSERT INTO public.finance_ledger(type,amount,currency,note)
  VALUES ('test-entry',100,'IRR','isolated assertion');
END;
$$;
\echo 'Finance ledger baseline field assertions passed.'

-- A member may request a booking only for an active facility. Manager decisions
-- can update only their status/note; the trigger derives reviewer and timestamp.
INSERT INTO public.sports_facilities(
  id,tenant_id,name,facility_type,created_by,status
) VALUES (
  '30000000-0000-4000-8000-000000000009',
  '10000000-0000-4000-8000-000000000001',
  'Synthetic Inactive Facility','sports_hall',
  '10000000-0000-4000-8000-000000000010','inactive'
);

DO $$
BEGIN
  IF has_table_privilege('authenticated','public.sports_facility_bookings','UPDATE')
     OR NOT has_column_privilege('authenticated','public.sports_facility_bookings','status','UPDATE')
     OR NOT has_column_privilege('authenticated','public.sports_facility_bookings','decision_note','UPDATE')
     OR has_column_privilege('authenticated','public.sports_facility_bookings','tenant_id','UPDATE')
     OR has_column_privilege('authenticated','public.sports_facility_bookings','requested_by','UPDATE')
     OR has_column_privilege('authenticated','public.sports_facility_bookings','facility_id','UPDATE')
     OR has_column_privilege('authenticated','public.sports_facility_bookings','title','UPDATE')
     OR has_column_privilege('authenticated','public.sports_facility_bookings','reviewed_by','UPDATE')
     OR has_column_privilege('authenticated','public.sports_facility_bookings','reviewed_at','UPDATE') THEN
    RAISE EXCEPTION 'facility booking update grants are not least-privilege';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.sports_facility_bookings
    WHERE id='30000000-0000-4000-8000-000000000003'
  ) THEN
    RAISE EXCEPTION 'synthetic booking fixture is missing';
  END IF;
END;
$$;

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000013',false);
INSERT INTO public.sports_facility_bookings(
  id,tenant_id,facility_id,requested_by,title,starts_at,ends_at,status
) VALUES (
  '30000000-0000-4000-8000-000000000010',
  '10000000-0000-4000-8000-000000000001',
  '30000000-0000-4000-8000-000000000002',
  '10000000-0000-4000-8000-000000000013',
  'Active Facility Request','2099-02-01T10:00:00Z','2099-02-01T11:00:00Z','pending'
);
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.sports_facility_bookings
    WHERE id='30000000-0000-4000-8000-000000000010' AND status='pending'
  ) THEN
    RAISE EXCEPTION 'valid active-facility member request was not accepted';
  END IF;
  BEGIN
    INSERT INTO public.sports_facility_bookings(
      id,tenant_id,facility_id,requested_by,title,starts_at,ends_at,status
    ) VALUES (
      '30000000-0000-4000-8000-000000000011',
      '10000000-0000-4000-8000-000000000001',
      '30000000-0000-4000-8000-000000000009',
      '10000000-0000-4000-8000-000000000013',
      'Inactive Facility Request','2099-02-01T10:00:00Z','2099-02-01T11:00:00Z','pending'
    );
    RAISE EXCEPTION 'pending booking for an inactive facility was accepted';
  EXCEPTION WHEN check_violation OR insufficient_privilege THEN NULL;
  END;
END;
$$;
RESET ROLE;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.sports_facility_bookings WHERE id='30000000-0000-4000-8000-000000000011') THEN
    RAISE EXCEPTION 'inactive facility booking persisted';
  END IF;
END;
$$;

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000010',false);
DO $$
BEGIN
  BEGIN
    UPDATE public.sports_facility_bookings SET title='Tampered title'
    WHERE id='30000000-0000-4000-8000-000000000010';
    RAISE EXCEPTION 'manager could edit booking title directly';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    UPDATE public.sports_facility_bookings SET tenant_id='10000000-0000-4000-8000-000000000002'
    WHERE id='30000000-0000-4000-8000-000000000010';
    RAISE EXCEPTION 'manager could reassign a booking to another tenant';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$$;
UPDATE public.sports_facility_bookings
SET status='rejected', decision_note='Synthetic regression decision'
WHERE id='30000000-0000-4000-8000-000000000010' AND status='pending';
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.sports_facility_bookings
    WHERE id='30000000-0000-4000-8000-000000000010'
      AND status='rejected'
      AND reviewed_by='10000000-0000-4000-8000-000000000010'
      AND reviewed_at IS NOT NULL
  ) THEN RAISE EXCEPTION 'permitted booking decision did not record trusted reviewer'; END IF;
END;
$$;
RESET ROLE;

-- The later migration must retain the operating-hours and active-block guard.
INSERT INTO public.sports_facility_bookings(
  id,tenant_id,facility_id,requested_by,title,starts_at,ends_at,status
) VALUES (
  '30000000-0000-4000-8000-000000000012',
  '10000000-0000-4000-8000-000000000001',
  '30000000-0000-4000-8000-000000000002',
  '10000000-0000-4000-8000-000000000013',
  'Synthetic Maintenance-Overlap Request','2099-01-01T11:30:00Z','2099-01-01T12:00:00Z','pending'
);
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000010',false);
DO $$
BEGIN
  BEGIN
    UPDATE public.sports_facility_bookings SET status='approved'
    WHERE id='30000000-0000-4000-8000-000000000012';
    RAISE EXCEPTION 'booking overlapping an active maintenance block was approved';
  EXCEPTION WHEN exclusion_violation THEN NULL;
  END;
END;
$$;
RESET ROLE;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.sports_facility_bookings
    WHERE id='30000000-0000-4000-8000-000000000012' AND status='pending'
  ) THEN RAISE EXCEPTION 'maintenance-block rejection did not preserve pending state'; END IF;
END;
$$;
\echo 'Facility booking status, active-facility and least-privilege assertions passed.'

-- The announcement API permits owner/admin only. Match that contract in RLS,
-- prevent client-set publication fields, and expose publication via a checked RPC.
DO $$
BEGIN
  IF has_table_privilege('authenticated','public.sports_public_announcements','UPDATE')
     OR has_column_privilege('authenticated','public.sports_public_announcements','is_public','INSERT')
     OR has_column_privilege('authenticated','public.sports_public_announcements','published_at','INSERT')
     OR has_column_privilege('authenticated','public.sports_public_announcements','published_by','INSERT')
     OR has_column_privilege('authenticated','public.sports_public_announcements','is_public','UPDATE') THEN
    RAISE EXCEPTION 'announcement publication columns remain directly writable';
  END IF;
  IF NOT has_function_privilege('authenticated','public.set_sports_announcement_publication(uuid,uuid,boolean)','EXECUTE')
     OR has_function_privilege('anon','public.set_sports_announcement_publication(uuid,uuid,boolean)','EXECUTE') THEN
    RAISE EXCEPTION 'announcement publication RPC grants are incorrect';
  END IF;
END;
$$;

INSERT INTO auth.users(id) VALUES ('10000000-0000-4000-8000-000000000014') ON CONFLICT (id) DO NOTHING;
INSERT INTO public.sports_tenant_memberships(tenant_id,user_id,role,status)
SELECT '10000000-0000-4000-8000-000000000001',
       '10000000-0000-4000-8000-000000000014','staff','active'
WHERE NOT EXISTS (
  SELECT 1 FROM public.sports_tenant_memberships
  WHERE tenant_id='10000000-0000-4000-8000-000000000001'
    AND user_id='10000000-0000-4000-8000-000000000014'
);

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000014',false);
DO $$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM public.sports_public_announcements;
  IF n <> 0 THEN RAISE EXCEPTION 'staff can read manager-only announcement records'; END IF;
  BEGIN
    INSERT INTO public.sports_public_announcements(
      tenant_id,title,summary,body,category,created_by
    ) VALUES (
      '10000000-0000-4000-8000-000000000001',
      'Staff announcement regression','Test summary','Test body','notice',
      '10000000-0000-4000-8000-000000000014'
    );
    RAISE EXCEPTION 'staff created a manager-only announcement';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM 1 FROM public.set_sports_announcement_publication(
      '10000000-0000-4000-8000-000000000001',
      '40000000-0000-4000-8000-000000000001',true
    );
    RAISE EXCEPTION 'staff published an announcement';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$$;
RESET ROLE;

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000010',false);
INSERT INTO public.sports_public_announcements(
  tenant_id,title,summary,body,category,created_by
) VALUES (
  '10000000-0000-4000-8000-000000000001',
  'Synthetic publication regression','Test summary','Test body','notice',
  '10000000-0000-4000-8000-000000000010'
);
DO $$
DECLARE v_id uuid; n integer;
BEGIN
  SELECT id INTO v_id FROM public.sports_public_announcements
  WHERE title='Synthetic publication regression';
  IF v_id IS NULL THEN RAISE EXCEPTION 'owner could not create an announcement draft'; END IF;
  BEGIN
    UPDATE public.sports_public_announcements
    SET is_public=true,published_at=now(),published_by='10000000-0000-4000-8000-000000000010'
    WHERE id=v_id;
    RAISE EXCEPTION 'direct publication update was accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  SELECT count(*) INTO n FROM public.set_sports_announcement_publication(
    '10000000-0000-4000-8000-000000000001',v_id,true
  );
  IF n<>1 THEN RAISE EXCEPTION 'authorized publication RPC did not update one row'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.sports_public_announcements
    WHERE id=v_id AND is_public=true AND published_at IS NOT NULL
      AND published_by='10000000-0000-4000-8000-000000000010'
  ) THEN RAISE EXCEPTION 'publication metadata was not set by the RPC'; END IF;
END;
$$;
RESET ROLE;

SET ROLE anon;
DO $$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM public.get_public_sports_announcements('synthetic-tenant-one')
  WHERE title='Synthetic publication regression' AND published_at IS NOT NULL;
  IF n<>1 THEN RAISE EXCEPTION 'authorized announcement was not returned by the public feed'; END IF;
END;
$$;
RESET ROLE;

ROLLBACK;
\echo 'Finance, facility booking and announcement security regression assertions passed.'
