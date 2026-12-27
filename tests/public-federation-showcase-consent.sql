\set ON_ERROR_STOP on
BEGIN;

-- Synthetic tenant/member fixtures are supplied by migration-replay-pre-security-seed.sql.
UPDATE public.sports_member_private
SET birth_date=date '2000-01-01'
WHERE member_id='10000000-0000-4000-8000-000000000030';

INSERT INTO storage.objects(bucket_id,name)
VALUES (
  'sports-media-consent-evidence',
  '10000000-0000-4000-8000-000000000001/10000000-0000-4000-8000-000000000030/federation-honors-consent.pdf'
);

INSERT INTO public.sports_member_media_consents (
  tenant_id,member_id,scopes,signer_name,signer_role,signed_on,evidence_path,recorded_by
) VALUES (
  '10000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000030',
  ARRAY['public_name','honors']::text[],
  'Synthetic Adult Athlete','athlete',current_date,
  '10000000-0000-4000-8000-000000000001/10000000-0000-4000-8000-000000000030/federation-honors-consent.pdf',
  '10000000-0000-4000-8000-000000000010'
);

INSERT INTO public.sports_board_positions(tenant_id,title,is_active)
VALUES ('10000000-0000-4000-8000-000000000001','رئیس هیئت',true);

INSERT INTO public.sports_board_membership_terms(
  tenant_id,member_id,position_id,position_title_snapshot,start_date
)
SELECT
  '10000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000030',
  p.id,p.title,current_date
FROM public.sports_board_positions p
WHERE p.tenant_id='10000000-0000-4000-8000-000000000001'
  AND p.title='رئیس هیئت';

INSERT INTO public.sports_honors(
  tenant_id,honor_type,title,achievement_year,image_path,subject_name,
  recipient_display,consent_status,minor_subject,guardian_consent_confirmed,
  is_public,published_at,member_id,subject_kind,submission_status
) VALUES (
  '10000000-0000-4000-8000-000000000001',
  'medal','Synthetic Public Honor',2026,
  '10000000-0000-4000-8000-000000000001/synthetic-honor.jpg',
  'Synthetic Athlete One','Synthetic Athlete One','approved',false,false,
  true,now(),'10000000-0000-4000-8000-000000000030','person','approved'
);

DO $federation_showcase_test$
DECLARE
  v_count integer;
  v_name text;
  v_image_path text;
  v_honor_id uuid;
BEGIN
  IF NOT has_function_privilege('anon','public.get_public_sports_board(text)','EXECUTE') THEN
    RAISE EXCEPTION 'anonymous public board RPC is not executable';
  END IF;
  IF has_column_privilege('anon','public.sports_honors','image_path','SELECT') THEN
    RAISE EXCEPTION 'anonymous direct access to raw honor image paths remains enabled';
  END IF;

  SELECT count(*) INTO v_count
  FROM public.get_public_sports_board('synthetic-tenant-one')
  WHERE full_name='Synthetic Athlete One' AND position_title='رئیس هیئت';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'active board member with public_name evidence was not projected';
  END IF;

  SELECT id,recipient_display,image_path INTO v_honor_id,v_name,v_image_path
  FROM public.get_public_sports_honors('synthetic-tenant-one')
  WHERE title='Synthetic Public Honor';
  IF v_honor_id IS NULL OR v_name <> 'Synthetic Athlete One'
     OR v_image_path <> '10000000-0000-4000-8000-000000000001/synthetic-honor.jpg' THEN
    RAISE EXCEPTION 'honor name/image did not require and honor signed honors-scope evidence';
  END IF;

  PERFORM set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000010',true);
  PERFORM public.revoke_sports_member_media_consent(
    '10000000-0000-4000-8000-000000000001',
    (SELECT id FROM public.sports_member_media_consents
      WHERE tenant_id='10000000-0000-4000-8000-000000000001'
        AND member_id='10000000-0000-4000-8000-000000000030'
        AND status='active')
  );

  SELECT count(*) INTO v_count
  FROM public.get_public_sports_board('synthetic-tenant-one')
  WHERE full_name='Synthetic Athlete One';
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'revoked public_name scope still exposes the board member';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.sports_honors
    WHERE id=v_honor_id AND is_public IS TRUE
  ) THEN
    RAISE EXCEPTION 'revoking honors scope did not unpublish the linked honor';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.get_public_sports_honors('synthetic-tenant-one')
    WHERE id=v_honor_id
  ) THEN
    RAISE EXCEPTION 'revoked honor remains in the public honors feed';
  END IF;
END
$federation_showcase_test$;

ROLLBACK;
\echo 'Shared federation roster and honors consent assertions passed.'
