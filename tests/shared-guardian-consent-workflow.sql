\set ON_ERROR_STOP on
-- Isolated migration-replay fixtures only. No live tenant data is used.
BEGIN;

UPDATE public.sports_member_private
SET birth_date = (current_date - interval '17 years')::date
WHERE tenant_id = '10000000-0000-4000-8000-000000000001'
  AND member_id = '10000000-0000-4000-8000-000000000030';

SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000010',true);

DO $guardian_request_test$
DECLARE
  v_request_id uuid;
  v_status text;
  v_delivery text;
  v_event_count integer;
BEGIN
  IF NOT has_table_privilege('authenticated','public.sports_guardian_consent_requests','INSERT')
     AND has_table_privilege('anon','public.sports_guardian_consent_requests','SELECT') THEN
    RAISE EXCEPTION 'guardian request table grants are too broad';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_class c
    WHERE c.oid='public.sports_guardian_consent_requests'::regclass
      AND c.relrowsecurity AND c.relforcerowsecurity
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_class c
    WHERE c.oid='public.sports_guardian_consent_events'::regclass
      AND c.relrowsecurity AND c.relforcerowsecurity
  ) THEN
    RAISE EXCEPTION 'guardian consent request/event tables must force RLS';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname='create_sports_guardian_consent_request'
      AND p.prosecdef AND has_function_privilege('authenticated',p.oid,'EXECUTE')
      AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
  ) THEN
    RAISE EXCEPTION 'secure guardian request RPC permissions are incorrect';
  END IF;

  IF has_table_privilege('authenticated','public.sports_guardian_consent_requests','INSERT')
     OR has_table_privilege('authenticated','public.sports_guardian_consent_requests','UPDATE')
     OR has_table_privilege('authenticated','public.sports_guardian_consent_requests','DELETE') THEN
    RAISE EXCEPTION 'authenticated users can directly mutate guardian consent records';
  END IF;

  v_request_id := public.create_sports_guardian_consent_request(
    '10000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000030',
    ARRAY['public_name','photo']::text[]
  );

  SELECT status,delivery_status INTO v_status,v_delivery
  FROM public.sports_guardian_consent_requests WHERE id=v_request_id;
  IF v_status <> 'pending_delivery' OR v_delivery <> 'provider_unconfigured' THEN
    RAISE EXCEPTION 'request must remain pending until an actual guardian delivery provider is configured';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.sports_guardian_consent_events
    WHERE request_id=v_request_id AND event_type='request_created'
      AND details->'scopes' = '["public_name","photo"]'::jsonb
  ) THEN
    RAISE EXCEPTION 'guardian request creation event/scope audit was not persisted';
  END IF;

  SELECT count(*) INTO v_event_count
  FROM public.sports_guardian_consent_events WHERE request_id=v_request_id;
  IF v_event_count <> 1 THEN
    RAISE EXCEPTION 'unexpected initial guardian consent event count';
  END IF;

  PERFORM public.cancel_sports_guardian_consent_request(
    '10000000-0000-4000-8000-000000000001',v_request_id,'synthetic test cancellation'
  );

  SELECT status INTO v_status
  FROM public.sports_guardian_consent_requests WHERE id=v_request_id;
  IF v_status <> 'cancelled' THEN
    RAISE EXCEPTION 'request cancellation was not persisted';
  END IF;

  SELECT count(*) INTO v_event_count
  FROM public.sports_guardian_consent_events
  WHERE request_id=v_request_id AND event_type IN ('request_created','request_cancelled');
  IF v_event_count <> 2 THEN
    RAISE EXCEPTION 'request cancellation event was not appended';
  END IF;
END
$guardian_request_test$;

ROLLBACK;
\echo 'Shared guardian consent request workflow assertions passed.'
