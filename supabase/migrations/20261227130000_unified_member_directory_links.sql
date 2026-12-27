-- Strengthen tenant-safe links to the canonical member directory.
-- Reuse existing competition registrations and specialist profile tables; do not
-- create parallel roster, coach, or referee directories.
BEGIN;

CREATE UNIQUE INDEX IF NOT EXISTS sports_members_id_tenant_uidx
  ON public.sports_members (id, tenant_id);
CREATE UNIQUE INDEX IF NOT EXISTS sports_events_id_tenant_uidx
  ON public.sports_events (id, tenant_id);

-- Specialist profiles already use member_id as their canonical identity link.
-- Add explicit tenant-scoped constraints if an earlier migration did not.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sports_coach_profiles_member_tenant_fk') THEN
    ALTER TABLE public.sports_coach_profiles
      ADD CONSTRAINT sports_coach_profiles_member_tenant_fk
      FOREIGN KEY (member_id, tenant_id)
      REFERENCES public.sports_members (id, tenant_id)
      ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sports_referee_profiles_member_tenant_fk') THEN
    ALTER TABLE public.sports_referee_profiles
      ADD CONSTRAINT sports_referee_profiles_member_tenant_fk
      FOREIGN KEY (member_id, tenant_id)
      REFERENCES public.sports_members (id, tenant_id)
      ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sports_results_member_tenant_fk') THEN
    ALTER TABLE public.sports_results
      ADD CONSTRAINT sports_results_member_tenant_fk
      FOREIGN KEY (member_id, tenant_id)
      REFERENCES public.sports_members (id, tenant_id)
      ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sports_honors_member_tenant_fk') THEN
    ALTER TABLE public.sports_honors
      ADD CONSTRAINT sports_honors_member_tenant_fk
      FOREIGN KEY (member_id, tenant_id)
      REFERENCES public.sports_members (id, tenant_id)
      ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sports_competition_registrations_member_tenant_fk') THEN
    ALTER TABLE public.sports_competition_registrations
      ADD CONSTRAINT sports_competition_registrations_member_tenant_fk
      FOREIGN KEY (member_id, tenant_id)
      REFERENCES public.sports_members (id, tenant_id)
      ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sports_competition_registrations_event_tenant_fk') THEN
    ALTER TABLE public.sports_competition_registrations
      ADD CONSTRAINT sports_competition_registrations_event_tenant_fk
      FOREIGN KEY (event_id, tenant_id)
      REFERENCES public.sports_events (id, tenant_id)
      ON DELETE RESTRICT;
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS sports_coach_profiles_member_tenant_idx
  ON public.sports_coach_profiles (tenant_id, member_id);
CREATE INDEX IF NOT EXISTS sports_referee_profiles_member_tenant_idx
  ON public.sports_referee_profiles (tenant_id, member_id);
CREATE INDEX IF NOT EXISTS sports_results_member_tenant_idx
  ON public.sports_results (tenant_id, member_id) WHERE member_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS sports_honors_member_tenant_idx
  ON public.sports_honors (tenant_id, member_id) WHERE member_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS sports_competition_registrations_member_tenant_idx
  ON public.sports_competition_registrations (tenant_id, member_id, created_at DESC);
CREATE INDEX IF NOT EXISTS sports_competition_registrations_event_status_idx
  ON public.sports_competition_registrations (tenant_id, event_id, status, created_at DESC);

COMMIT;
