\set ON_ERROR_STOP on

-- Behavioral Hall of Fame RLS workflow using only migration-replay synthetic tenants.
-- Tenant one owner creates and approves; other tenant owner and coach cannot manage it;
-- anonymous visitors can read only approved, consent-cleared public columns.

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000010',false);

INSERT INTO public.sports_hall_of_fame(
 tenant_id,athlete_name,display_title,discipline_name,image_url,biography,status,medal_type,
 achievement_date,consent_status,minor_subject,guardian_consent_confirmed,created_by
) VALUES (
 '10000000-0000-4000-8000-000000000001',
 'Synthetic Hall Athlete','Synthetic Provincial Champion','volleyball',
 '10000000-0000-4000-8000-000000000001/hall-of-fame/123e4567-e89b-12d3-a456-426614174000.jpg',
 'Synthetic record for isolated RLS verification','pending','gold',
 DATE '2026-11-30','approved',false,false,
 '10000000-0000-4000-8000-000000000010'
) RETURNING set_config('test.hall_of_fame_id', id::text, false);

DO $$
DECLARE n integer;
BEGIN
 SELECT count(*) INTO n FROM public.sports_hall_of_fame
 WHERE id=current_setting('test.hall_of_fame_id')::uuid AND status='pending';
 IF n<>1 THEN RAISE EXCEPTION 'tenant owner could not retrieve newly created pending honor'; END IF;
END $$;

UPDATE public.sports_hall_of_fame
SET status='approved', approved_by='10000000-0000-4000-8000-000000000010', approved_at=now()
WHERE id=current_setting('test.hall_of_fame_id')::uuid
  AND tenant_id='10000000-0000-4000-8000-000000000001';

DO $$
DECLARE n integer;
BEGIN
 SELECT count(*) INTO n FROM public.sports_hall_of_fame
 WHERE id=current_setting('test.hall_of_fame_id')::uuid AND status='approved' AND approved_at IS NOT NULL;
 IF n<>1 THEN RAISE EXCEPTION 'manager approval did not persist'; END IF;
END $$;
RESET ROLE;

-- A different tenant owner must neither read nor update this tenant's record.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000020',false);
DO $$
DECLARE n integer;
BEGIN
 SELECT count(*) INTO n FROM public.sports_hall_of_fame
 WHERE id=current_setting('test.hall_of_fame_id')::uuid;
 IF n<>0 THEN RAISE EXCEPTION 'cross-tenant manager read Hall of Fame record'; END IF;
 UPDATE public.sports_hall_of_fame SET status='pending'
 WHERE id=current_setting('test.hall_of_fame_id')::uuid;
 GET DIAGNOSTICS n = ROW_COUNT;
 IF n<>0 THEN RAISE EXCEPTION 'cross-tenant manager changed Hall of Fame record'; END IF;
END $$;
RESET ROLE;

-- Coaches are not granted manager access to the Hall of Fame.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000011',false);
DO $$
DECLARE n integer;
BEGIN
 SELECT count(*) INTO n FROM public.sports_hall_of_fame
 WHERE id=current_setting('test.hall_of_fame_id')::uuid;
 IF n<>0 THEN RAISE EXCEPTION 'coach can read manager-only Hall of Fame record'; END IF;
END $$;
RESET ROLE;

-- Public access sees the approved, consent-cleared row and not pending rows.
SET ROLE anon;
DO $$
DECLARE n integer;
BEGIN
 SELECT count(*) INTO n FROM public.sports_hall_of_fame
 WHERE id=current_setting('test.hall_of_fame_id')::uuid;
 IF n<>1 THEN RAISE EXCEPTION 'anonymous visitor cannot read approved consent-cleared honor'; END IF;
 IF NOT public.can_read_public_sports_honor_image('10000000-0000-4000-8000-000000000001/hall-of-fame/123e4567-e89b-12d3-a456-426614174000.jpg') THEN
   RAISE EXCEPTION 'anonymous visitor cannot access approved Hall of Fame image';
 END IF;
 IF public.can_read_public_sports_honor_image('10000000-0000-4000-8000-000000000001/hall-of-fame/private-evidence.pdf') THEN
   RAISE EXCEPTION 'anonymous visitor can access private evidence path';
 END IF;
 BEGIN
   PERFORM document_url FROM public.sports_hall_of_fame
   WHERE id=current_setting('test.hall_of_fame_id')::uuid;
   RAISE EXCEPTION 'anonymous visitor can read private evidence document';
 EXCEPTION WHEN insufficient_privilege THEN
   NULL;
 END;
END $$;
RESET ROLE;

-- Database constraints independently reject publication without guardian consent.
DO $$
BEGIN
 BEGIN
   INSERT INTO public.sports_hall_of_fame(
    tenant_id,athlete_name,display_title,discipline_name,status,achievement_date,
    consent_status,minor_subject,guardian_consent_confirmed
   ) VALUES (
    '10000000-0000-4000-8000-000000000001','Synthetic Minor','Synthetic Junior Award',
    'volleyball','approved',DATE '2026-11-30','approved',true,false
   );
   RAISE EXCEPTION 'minor honor without guardian consent was accepted';
 EXCEPTION WHEN check_violation THEN
   NULL;
 END;
END $$;

\echo 'Hall of Fame behavioral RLS, approval, tenant isolation and public privacy assertions passed.'
