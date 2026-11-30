\set ON_ERROR_STOP on

-- Synthetic renewal review uses the athlete-account link created by the preceding
-- event-registration replay assertion. This is isolated test data only.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000013',false);
INSERT INTO public.sports_membership_renewal_requests(
 tenant_id,member_id,requested_by,note,status
) VALUES (
 '10000000-0000-4000-8000-000000000001',
 '10000000-0000-4000-8000-000000000030',
 '10000000-0000-4000-8000-000000000013',
 'Synthetic renewal request','pending'
);
RESET ROLE;

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000010',false);
SELECT public.review_sports_membership_renewal(
 '10000000-0000-4000-8000-000000000001',
 (SELECT id FROM public.sports_membership_renewal_requests
  WHERE member_id='10000000-0000-4000-8000-000000000030'
    AND requested_by='10000000-0000-4000-8000-000000000013'
  ORDER BY created_at DESC LIMIT 1),
 'approved','Synthetic approval','2099-12-31'::date
);
RESET ROLE;

DO $renewal_approved_assertions$
DECLARE v_expiry date; v_status text; v_audit_count integer;
BEGIN
 SELECT membership_expires_at,status INTO v_expiry,v_status
 FROM public.sports_members
 WHERE id='10000000-0000-4000-8000-000000000030';
 IF v_expiry <> date '2099-12-31' OR v_status <> 'active' THEN
   RAISE EXCEPTION 'approved renewal did not update member status and expiry';
 END IF;
 SELECT count(*) INTO v_audit_count
 FROM public.sports_membership_renewal_audit
 WHERE member_id='10000000-0000-4000-8000-000000000030'
   AND actor_id='10000000-0000-4000-8000-000000000010'
   AND from_status='pending' AND to_status='approved'
   AND membership_expires_at=date '2099-12-31';
 IF v_audit_count <> 1 THEN RAISE EXCEPTION 'renewal decision audit record missing'; END IF;
 IF NOT (SELECT relforcerowsecurity FROM pg_class WHERE oid='public.sports_membership_renewal_audit'::regclass)
 OR has_table_privilege('authenticated','public.sports_membership_renewal_audit','SELECT')
 OR has_table_privilege('anon','public.sports_membership_renewal_audit','SELECT')
 OR NOT has_table_privilege('service_role','public.sports_membership_renewal_audit','SELECT') THEN
   RAISE EXCEPTION 'renewal audit access controls are incorrect';
 END IF;
 IF has_table_privilege('authenticated','public.sports_membership_renewal_requests','UPDATE')
 OR EXISTS (
   SELECT 1 FROM pg_policies
   WHERE schemaname='public'
     AND tablename='sports_membership_renewal_requests'
     AND policyname='sports_renewals_update_admin'
 ) THEN
   RAISE EXCEPTION 'direct renewal UPDATE must be revoked; decisions must use the atomic review RPC';
 END IF;
END $renewal_approved_assertions$;

-- A manager from another tenant must not decide this request.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000020',false);
DO $renewal_tenant_isolation$
DECLARE v_request uuid;
BEGIN
 SELECT id INTO v_request FROM public.sports_membership_renewal_requests
 WHERE member_id='10000000-0000-4000-8000-000000000030'
   AND requested_by='10000000-0000-4000-8000-000000000013'
 ORDER BY created_at DESC LIMIT 1;
 BEGIN
   PERFORM public.review_sports_membership_renewal(
     '10000000-0000-4000-8000-000000000001',v_request,'rejected','Cross tenant attempt',NULL
   );
   RAISE EXCEPTION 'cross-tenant renewal review was accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END $renewal_tenant_isolation$;
RESET ROLE;

\echo 'Membership renewal approval, expiry update, audit and tenant isolation assertions passed.'
