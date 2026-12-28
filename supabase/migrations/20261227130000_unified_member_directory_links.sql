-- Strengthen tenant-safe links to the canonical member directory.
-- Reuse the existing canonical member, coach-profile and referee-profile tables; do not create parallel directories.
BEGIN;

CREATE UNIQUE INDEX IF NOT EXISTS sports_members_id_tenant_uidx
  ON public.sports_members (id, tenant_id);
CREATE UNIQUE INDEX IF NOT EXISTS sports_events_id_tenant_uidx
  ON public.sports_events (id, tenant_id);

DO $$
BEGIN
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
END
$$;

CREATE INDEX IF NOT EXISTS sports_results_member_tenant_idx
  ON public.sports_results (tenant_id, member_id) WHERE member_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS sports_honors_member_tenant_idx
  ON public.sports_honors (tenant_id, member_id) WHERE member_id IS NOT NULL;

COMMIT;
