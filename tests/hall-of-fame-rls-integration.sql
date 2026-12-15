\set ON_ERROR_STOP on

-- Behavioral RLS workflow against the canonical sports_honors table.
-- The legacy sports_hall_of_fame table is retained for historical audit only.
-- Tenant one owner creates and publishes; another tenant and coaches cannot manage it;
-- anonymous visitors see only published, consent-cleared allowlisted fields.

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000010',false);

INSERT INTO public.sports_honors(
 tenant_id,honor_type,title,sport_type,achievement_year,image_path,
 recipient_display,consent_status,minor_subject,guardian_consent_confirmed,
 is_public,published_at,published_by,created_by
) VALUES (
 '10000000-0000-4000-8000-000000000001',
 'achievement','Synthetic Provincial Champion','volleyball',2026,
 '10000000-0000-4000-8000-000000000001/hall-of-fame/123e4567-e89b-12d3-a456-426614174000.jpg',
 'Synthetic Hall Athlete','approved',false,false,
 false,NULL,NULL,'10000000-0000-4000-8000-000000000010'
) RETURNING set_config('test.hall_of_fame_id', id::text, false);

DO $$
DECLARE n integer;
BEGIN
 SELECT count(id) INTO n FROM public.sports_honors
 WHERE id=current_setting('test.hall_of_fame_id')::uuid AND is_public=false;
 IF n<>1 THEN RAISE EXCEPTION 'tenant owner could not retrieve newly created draft honor'; END IF;
END $$;

UPDATE public.sports_honors
SET is_public=true,published_at=now(),published_by='10000000-0000-4000-8000-000000000010'
WHERE id=current_setting('test.hall_of_fame_id')::uuid
  AND tenant_id='10000000-0000-4000-8000-000000000001';

INSERT INTO public.sports_honors(
 tenant_id,honor_type,title,sport_type,achievement_year,
 consent_status,minor_subject,guardian_consent_confirmed,is_public,created_by
) VALUES (
 '10000000-0000-4000-8000-000000000001',
 'achievement','Synthetic Private Draft Honor','volleyball',2025,
 'pending',false,false,false,'10000000-0000-4000-8000-000000000010'
) RETURNING set_config('test.hall_of_fame_draft_id', id::text, false);

DO $$
DECLARE n integer;
BEGIN
 SELECT count(id) INTO n FROM public.sports_honors
 WHERE id=current_setting('test.hall_of_fame_id')::uuid AND is_public=true AND published_at IS NOT NULL;
 IF n<>1 THEN RAISE EXCEPTION 'manager publication did not persist'; END IF;
END $$;
RESET ROLE;

-- A different tenant owner must neither read nor update this tenant's record.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000020',false);
DO $$
DECLARE n integer;
BEGIN
 SELECT count(id) INTO n FROM public.sports_honors
 WHERE id=current_setting('test.hall_of_fame_id')::uuid;
 IF n<>0 THEN RAISE EXCEPTION 'cross-tenant manager read honor'; END IF;
 UPDATE public.sports_honors SET is_public=false
 WHERE id=current_setting('test.hall_of_fame_id')::uuid;
 GET DIAGNOSTICS n = ROW_COUNT;
 IF n<>0 THEN RAISE EXCEPTION 'cross-tenant manager changed honor'; END IF;
END $$;
RESET ROLE;

-- Coaches may see public honors, but cannot read manager-only draft rows.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000011',false);
DO $$
DECLARE n integer;
BEGIN
 SELECT count(id) INTO n FROM public.sports_honors
 WHERE id=current_setting('test.hall_of_fame_draft_id')::uuid;
 IF n<>0 THEN RAISE EXCEPTION 'coach can read manager-only draft honor'; END IF;
 SELECT count(id) INTO n FROM public.sports_honors
 WHERE id=current_setting('test.hall_of_fame_id')::uuid;
 IF n<>1 THEN RAISE EXCEPTION 'coach cannot read published public honor'; END IF;
END $$;
RESET ROLE;

-- Public access sees the published, consent-cleared row but never private evidence.
SET ROLE anon;
DO $$
DECLARE n integer;
BEGIN
 SELECT count(id) INTO n FROM public.sports_honors
 WHERE id=current_setting('test.hall_of_fame_id')::uuid;
 IF n<>1 THEN RAISE EXCEPTION 'anonymous visitor cannot read published consent-cleared honor'; END IF;
 IF NOT public.can_read_public_sports_honor_image('10000000-0000-4000-8000-000000000001/hall-of-fame/123e4567-e89b-12d3-a456-426614174000.jpg') THEN
   RAISE EXCEPTION 'anonymous visitor cannot access approved Hall of Fame image';
 END IF;
 IF public.can_read_public_sports_honor_image('10000000-0000-4000-8000-000000000001/hall-of-fame/private-evidence.pdf') THEN
   RAISE EXCEPTION 'anonymous visitor can access private evidence path';
 END IF;
 BEGIN
   PERFORM document_path FROM public.sports_honors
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
   INSERT INTO public.sports_honors(
    tenant_id,honor_type,title,sport_type,achievement_year,consent_status,
    minor_subject,guardian_consent_confirmed,is_public
   ) VALUES (
    '10000000-0000-4000-8000-000000000001','achievement','Synthetic Junior Award',
    'volleyball',2026,'approved',true,false,true
   );
   RAISE EXCEPTION 'minor honor without guardian consent was accepted';
 EXCEPTION WHEN check_violation THEN
   NULL;
 END;
END $$;

\echo 'Canonical honors behavioral RLS, approval, tenant isolation and public privacy assertions passed.'
