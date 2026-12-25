-- Restore the narrowly scoped INSERT privilege required by the
-- SECURITY INVOKER public inquiry review RPC. The existing RLS policy
-- sports_members_insert_admin continues to restrict inserts to active
-- owner/admin memberships in the row's tenant.
BEGIN;
GRANT INSERT (status) ON TABLE public.sports_members TO authenticated;
COMMIT;
