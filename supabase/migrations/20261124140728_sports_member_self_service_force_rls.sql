-- Keep self-service tables consistent with the FORCE RLS posture of the sports core.
-- Supabase service_role retains its BYPASSRLS behavior for trusted server-side provisioning.
BEGIN;
ALTER TABLE public.sports_member_accounts FORCE ROW LEVEL SECURITY;
ALTER TABLE public.sports_membership_renewal_requests FORCE ROW LEVEL SECURITY;
COMMIT;
