-- Additive canonical catalogue references for core sports records.
-- Existing free-text sport_type values remain authoritative until reviewed mapping.
-- All references are nullable: legacy API clients and rows remain compatible.
-- This migration does not backfill, normalize, delete, or rewrite any record.
BEGIN;

ALTER TABLE public.sports_members
  ADD COLUMN IF NOT EXISTS sport_catalogue_id uuid;
ALTER TABLE public.sports_events
  ADD COLUMN IF NOT EXISTS sport_catalogue_id uuid;
ALTER TABLE public.sports_public_inquiries
  ADD COLUMN IF NOT EXISTS sport_catalogue_id uuid;
ALTER TABLE public.sports_public_directory
  ADD COLUMN IF NOT EXISTS sport_catalogue_id uuid;
ALTER TABLE public.sports_honors
  ADD COLUMN IF NOT EXISTS sport_catalogue_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sports_members_sport_catalogue_fk') THEN
    ALTER TABLE public.sports_members
      ADD CONSTRAINT sports_members_sport_catalogue_fk
      FOREIGN KEY (sport_catalogue_id) REFERENCES public.sports_catalogue(id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sports_events_sport_catalogue_fk') THEN
    ALTER TABLE public.sports_events
      ADD CONSTRAINT sports_events_sport_catalogue_fk
      FOREIGN KEY (sport_catalogue_id) REFERENCES public.sports_catalogue(id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sports_public_inquiries_sport_catalogue_fk') THEN
    ALTER TABLE public.sports_public_inquiries
      ADD CONSTRAINT sports_public_inquiries_sport_catalogue_fk
      FOREIGN KEY (sport_catalogue_id) REFERENCES public.sports_catalogue(id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sports_public_directory_sport_catalogue_fk') THEN
    ALTER TABLE public.sports_public_directory
      ADD CONSTRAINT sports_public_directory_sport_catalogue_fk
      FOREIGN KEY (sport_catalogue_id) REFERENCES public.sports_catalogue(id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sports_honors_sport_catalogue_fk') THEN
    ALTER TABLE public.sports_honors
      ADD CONSTRAINT sports_honors_sport_catalogue_fk
      FOREIGN KEY (sport_catalogue_id) REFERENCES public.sports_catalogue(id) ON DELETE RESTRICT;
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS sports_members_sport_catalogue_idx
  ON public.sports_members(tenant_id, sport_catalogue_id)
  WHERE sport_catalogue_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS sports_events_sport_catalogue_idx
  ON public.sports_events(tenant_id, sport_catalogue_id)
  WHERE sport_catalogue_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS sports_public_inquiries_sport_catalogue_idx
  ON public.sports_public_inquiries(tenant_id, sport_catalogue_id)
  WHERE sport_catalogue_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS sports_public_directory_sport_catalogue_idx
  ON public.sports_public_directory(tenant_id, sport_catalogue_id)
  WHERE sport_catalogue_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS sports_honors_sport_catalogue_idx
  ON public.sports_honors(tenant_id, sport_catalogue_id)
  WHERE sport_catalogue_id IS NOT NULL;

COMMIT;
