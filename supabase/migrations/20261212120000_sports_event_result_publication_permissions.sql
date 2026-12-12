-- Enable controlled public publication for tenant events and results.
-- Additive only: no existing records are deleted or made public.
BEGIN;

GRANT UPDATE (is_public, published_at, published_by)
  ON TABLE public.sports_events TO authenticated;

GRANT UPDATE (is_public, published_at, published_by)
  ON TABLE public.sports_results TO authenticated;

COMMIT;
