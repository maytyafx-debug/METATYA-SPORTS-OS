-- Account-to-member links are written only by the server-side service-role API.
-- Authenticated browser sessions may read their own link but cannot create or alter links.
BEGIN;
DROP POLICY IF EXISTS sports_member_accounts_insert_admin ON public.sports_member_accounts;
REVOKE INSERT ON TABLE public.sports_member_accounts FROM authenticated;
COMMIT;
