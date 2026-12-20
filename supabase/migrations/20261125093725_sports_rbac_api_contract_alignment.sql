-- Align API role checks with the existing least-privilege RLS policies.
-- Client-side hard deletion is not supported; records must use controlled status changes.
-- This migration changes privileges and policies only; it does not modify application rows.

BEGIN;

REVOKE DELETE ON TABLE
  public.sports_members,
  public.sports_events,
  public.sports_results
FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS sports_members_delete_admin ON public.sports_members;
DROP POLICY IF EXISTS sports_events_delete_admin ON public.sports_events;
DROP POLICY IF EXISTS sports_results_delete_admin ON public.sports_results;

COMMIT;
