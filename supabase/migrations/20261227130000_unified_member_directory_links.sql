-- Strengthen tenant-safe links to the canonical member directory.
-- Reuse existing competition, coach and referee tables; do not create parallel directories.
BEGIN;

CREATE UNIQUE INDEX IF NOT EXISTS sports_members_id_tenant_uidx
  ON public.sports_members (id, tenant_id);
CREATE UNIQUE INDEX IF NOT EXISTS sports_events_id_tenant_uidx
  ON public.sports_events (id, tenant_id);

-- Legacy coach/referee directories are the canonical persisted personnel tables.
-- Keep their member link nullable for existing records awaiting identity matching.
ALTER TABLE public.sports_coaches
  ADD COLUMN IF NOT EXISTS member_id uuid,
  ADD COLUMN IF NOT EXISTS credential_valid_until date;
ALTER TABLE public.sports_referees
  ADD COLUMN IF NOT EXISTS member_id uuid,
  ADD COLUMN IF NOT EXISTS credential_valid_until date,
  ADD COLUMN IF NOT EXISTS permitted_sports text[] NOT NULL DEFAULT '{}';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sports_coaches_member_tenant_fk') THEN
    ALTER TABLE public.sports_coaches
      ADD CONSTRAINT sports_coaches_member_tenant_fk
      FOREIGN KEY (member_id, tenant_id)
      REFERENCES public.sports_members (id, tenant_id)
      ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sports_referees_member_tenant_fk') THEN
    ALTER TABLE public.sports_referees
      ADD CONSTRAINT sports_referees_member_tenant_fk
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

CREATE UNIQUE INDEX IF NOT EXISTS sports_coaches_member_tenant_uidx
  ON public.sports_coaches (tenant_id, member_id) WHERE member_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS sports_referees_member_tenant_uidx
  ON public.sports_referees (tenant_id, member_id) WHERE member_id IS NOT NULL;

GRANT SELECT (member_id, credential_valid_until),
      INSERT (member_id, credential_valid_until),
      UPDATE (member_id, credential_valid_until)
  ON public.sports_coaches TO authenticated, service_role;
GRANT SELECT (member_id, credential_valid_until, permitted_sports),
      INSERT (member_id, credential_valid_until, permitted_sports),
      UPDATE (member_id, credential_valid_until, permitted_sports)
  ON public.sports_referees TO authenticated, service_role;
CREATE INDEX IF NOT EXISTS sports_results_member_tenant_idx
  ON public.sports_results (tenant_id, member_id) WHERE member_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS sports_honors_member_tenant_idx
  ON public.sports_honors (tenant_id, member_id) WHERE member_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS sports_competition_registrations_member_tenant_idx
  ON public.sports_competition_registrations (tenant_id, member_id, created_at DESC);
CREATE INDEX IF NOT EXISTS sports_competition_registrations_event_status_idx
  ON public.sports_competition_registrations (tenant_id, event_id, status, created_at DESC);

COMMIT;
