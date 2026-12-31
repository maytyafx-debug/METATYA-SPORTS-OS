-- Allow tenant managers to edit the full event registration/publication form.
-- The earlier lifecycle hardening intentionally narrowed event column privileges,
-- but did not include the later registration fields used by the admin editor.
-- This migration changes schema permissions only; it does not update event rows.

BEGIN;

ALTER TABLE public.sports_events
  ADD COLUMN IF NOT EXISTS registration_opens_at timestamptz,
  ADD COLUMN IF NOT EXISTS registration_closes_at timestamptz,
  ADD COLUMN IF NOT EXISTS registration_capacity integer,
  ADD COLUMN IF NOT EXISTS registration_instructions text;

GRANT INSERT (
  tenant_id,
  title,
  sport_type,
  sport_catalogue_id,
  event_date,
  location,
  registration_opens_at,
  registration_closes_at,
  registration_capacity,
  registration_instructions,
  is_public,
  published_at,
  published_by
) ON TABLE public.sports_events TO authenticated;

GRANT UPDATE (
  title,
  sport_type,
  sport_catalogue_id,
  event_date,
  location,
  registration_opens_at,
  registration_closes_at,
  registration_capacity,
  registration_instructions,
  status,
  is_public,
  published_at,
  published_by,
  change_reason
) ON TABLE public.sports_events TO authenticated;

-- Keep tenant reassignment and direct status insertion unavailable to clients.
REVOKE INSERT (tenant_id) ON TABLE public.sports_events
  FROM PUBLIC, anon, authenticated;
REVOKE INSERT (status) ON TABLE public.sports_events
  FROM PUBLIC, anon, authenticated;
REVOKE UPDATE (tenant_id) ON TABLE public.sports_events
  FROM PUBLIC, anon, authenticated;

COMMIT;
