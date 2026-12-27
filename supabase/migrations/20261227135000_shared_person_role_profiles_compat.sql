-- Shared Core: restore the existing canonical athlete/coach/referee role-profile relations.
-- This is an idempotent compatibility migration: existing tables and rows are not replaced.
BEGIN;

CREATE TABLE IF NOT EXISTS public.sports_athlete_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE CASCADE,
  member_id uuid NOT NULL,
  athlete_code text,
  gender text,
  county text,
  membership_status text NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  birth_date date,
  membership_number varchar,
  phone text,
  CONSTRAINT sports_athlete_profiles_member_id_tenant_id_key UNIQUE (member_id, tenant_id),
  CONSTRAINT sports_athlete_profiles_tenant_id_athlete_code_key UNIQUE (tenant_id, athlete_code),
  CONSTRAINT sports_athlete_profiles_member_id_tenant_id_fkey
    FOREIGN KEY (member_id, tenant_id) REFERENCES public.sports_members(id, tenant_id) ON DELETE RESTRICT,
  CONSTRAINT sports_athlete_profiles_gender_check
    CHECK (gender IS NULL OR gender IN ('female','male','unspecified')),
  CONSTRAINT sports_athlete_profiles_membership_status_check
    CHECK (membership_status IN ('pending','active','inactive','suspended','expired'))
);

CREATE TABLE IF NOT EXISTS public.sports_coach_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE CASCADE,
  member_id uuid NOT NULL,
  coach_code text,
  specialty text,
  coaching_grade text,
  certificate_valid_until date,
  professional_status text NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sports_coach_profiles_member_id_tenant_id_key UNIQUE (member_id, tenant_id),
  CONSTRAINT sports_coach_profiles_tenant_id_coach_code_key UNIQUE (tenant_id, coach_code),
  CONSTRAINT sports_coach_profiles_member_id_tenant_id_fkey
    FOREIGN KEY (member_id, tenant_id) REFERENCES public.sports_members(id, tenant_id) ON DELETE RESTRICT,
  CONSTRAINT sports_coach_profiles_professional_status_check
    CHECK (professional_status IN ('pending','active','inactive','suspended','expired'))
);

CREATE TABLE IF NOT EXISTS public.sports_referee_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE CASCADE,
  member_id uuid NOT NULL,
  referee_code text,
  referee_grade text,
  permitted_sports text[] NOT NULL DEFAULT '{}',
  card_valid_until date,
  activity_status text NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sports_referee_profiles_member_id_tenant_id_key UNIQUE (member_id, tenant_id),
  CONSTRAINT sports_referee_profiles_tenant_id_referee_code_key UNIQUE (tenant_id, referee_code),
  CONSTRAINT sports_referee_profiles_member_id_tenant_id_fkey
    FOREIGN KEY (member_id, tenant_id) REFERENCES public.sports_members(id, tenant_id) ON DELETE RESTRICT,
  CONSTRAINT sports_referee_profiles_activity_status_check
    CHECK (activity_status IN ('pending','active','inactive','suspended','expired'))
);

CREATE TABLE IF NOT EXISTS public.sports_specialist_profile_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE CASCADE,
  profile_type text NOT NULL,
  profile_id uuid NOT NULL,
  member_id uuid NOT NULL,
  action text NOT NULL,
  old_data jsonb,
  new_data jsonb,
  changed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sports_specialist_profile_history_type_check
    CHECK (profile_type IN ('athlete','coach','referee')),
  CONSTRAINT sports_specialist_profile_history_action_check
    CHECK (action IN ('create','update')),
  CONSTRAINT sports_specialist_profile_history_member_tenant_fk
    FOREIGN KEY (member_id, tenant_id) REFERENCES public.sports_members(id, tenant_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS sports_athlete_profiles_tenant_idx
  ON public.sports_athlete_profiles(tenant_id, membership_status);
CREATE INDEX IF NOT EXISTS sports_coach_profiles_tenant_idx
  ON public.sports_coach_profiles(tenant_id, professional_status);
CREATE INDEX IF NOT EXISTS sports_referee_profiles_tenant_idx
  ON public.sports_referee_profiles(tenant_id, activity_status);
CREATE INDEX IF NOT EXISTS sports_specialist_profile_history_tenant_idx
  ON public.sports_specialist_profile_history(tenant_id, member_id, created_at DESC);

ALTER TABLE public.sports_athlete_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_coach_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_referee_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_specialist_profile_history ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='sports_athlete_profiles' AND policyname='sports_athlete_profiles_admin_manage') THEN
    CREATE POLICY sports_athlete_profiles_admin_manage ON public.sports_athlete_profiles
      FOR ALL TO authenticated
      USING (EXISTS (SELECT 1 FROM public.sports_tenant_memberships tm
        WHERE tm.tenant_id=sports_athlete_profiles.tenant_id AND tm.user_id=auth.uid()
          AND tm.status='active' AND tm.role IN ('owner','admin')))
      WITH CHECK (EXISTS (SELECT 1 FROM public.sports_tenant_memberships tm
        WHERE tm.tenant_id=sports_athlete_profiles.tenant_id AND tm.user_id=auth.uid()
          AND tm.status='active' AND tm.role IN ('owner','admin')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='sports_coach_profiles' AND policyname='sports_coach_profiles_admin_manage') THEN
    CREATE POLICY sports_coach_profiles_admin_manage ON public.sports_coach_profiles
      FOR ALL TO authenticated
      USING (EXISTS (SELECT 1 FROM public.sports_tenant_memberships tm
        WHERE tm.tenant_id=sports_coach_profiles.tenant_id AND tm.user_id=auth.uid()
          AND tm.status='active' AND tm.role IN ('owner','admin')))
      WITH CHECK (EXISTS (SELECT 1 FROM public.sports_tenant_memberships tm
        WHERE tm.tenant_id=sports_coach_profiles.tenant_id AND tm.user_id=auth.uid()
          AND tm.status='active' AND tm.role IN ('owner','admin')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='sports_referee_profiles' AND policyname='sports_referee_profiles_admin_manage') THEN
    CREATE POLICY sports_referee_profiles_admin_manage ON public.sports_referee_profiles
      FOR ALL TO authenticated
      USING (EXISTS (SELECT 1 FROM public.sports_tenant_memberships tm
        WHERE tm.tenant_id=sports_referee_profiles.tenant_id AND tm.user_id=auth.uid()
          AND tm.status='active' AND tm.role IN ('owner','admin')))
      WITH CHECK (EXISTS (SELECT 1 FROM public.sports_tenant_memberships tm
        WHERE tm.tenant_id=sports_referee_profiles.tenant_id AND tm.user_id=auth.uid()
          AND tm.status='active' AND tm.role IN ('owner','admin')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='sports_specialist_profile_history' AND policyname='sports_specialist_history_admin_read') THEN
    CREATE POLICY sports_specialist_history_admin_read ON public.sports_specialist_profile_history
      FOR SELECT TO authenticated
      USING (EXISTS (SELECT 1 FROM public.sports_tenant_memberships tm
        WHERE tm.tenant_id=sports_specialist_profile_history.tenant_id AND tm.user_id=auth.uid()
          AND tm.status='active' AND tm.role IN ('owner','admin')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='sports_specialist_profile_history' AND policyname='sports_specialist_history_admin_insert') THEN
    CREATE POLICY sports_specialist_history_admin_insert ON public.sports_specialist_profile_history
      FOR INSERT TO authenticated
      WITH CHECK (EXISTS (SELECT 1 FROM public.sports_tenant_memberships tm
        WHERE tm.tenant_id=sports_specialist_profile_history.tenant_id AND tm.user_id=auth.uid()
          AND tm.status='active' AND tm.role IN ('owner','admin')));
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION public.sports_specialist_profile_touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.sports_specialist_profile_audit()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  INSERT INTO public.sports_specialist_profile_history
    (tenant_id, profile_type, profile_id, member_id, action, old_data, new_data, changed_by)
  VALUES
    (NEW.tenant_id, TG_ARGV[0], NEW.id, NEW.member_id,
     CASE WHEN TG_OP='INSERT' THEN 'create' ELSE 'update' END,
     CASE WHEN TG_OP='UPDATE' THEN to_jsonb(OLD) ELSE NULL END,
     to_jsonb(NEW), auth.uid());
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='sports_athlete_profile_audit' AND tgrelid='public.sports_athlete_profiles'::regclass AND NOT tgisinternal) THEN
    CREATE TRIGGER sports_athlete_profile_audit AFTER INSERT OR UPDATE ON public.sports_athlete_profiles
      FOR EACH ROW EXECUTE FUNCTION public.sports_specialist_profile_audit('athlete');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='sports_athlete_profile_touch_updated_at' AND tgrelid='public.sports_athlete_profiles'::regclass AND NOT tgisinternal) THEN
    CREATE TRIGGER sports_athlete_profile_touch_updated_at BEFORE UPDATE ON public.sports_athlete_profiles
      FOR EACH ROW EXECUTE FUNCTION public.sports_specialist_profile_touch_updated_at();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='sports_coach_profile_audit' AND tgrelid='public.sports_coach_profiles'::regclass AND NOT tgisinternal) THEN
    CREATE TRIGGER sports_coach_profile_audit AFTER INSERT OR UPDATE ON public.sports_coach_profiles
      FOR EACH ROW EXECUTE FUNCTION public.sports_specialist_profile_audit('coach');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='sports_coach_profile_touch_updated_at' AND tgrelid='public.sports_coach_profiles'::regclass AND NOT tgisinternal) THEN
    CREATE TRIGGER sports_coach_profile_touch_updated_at BEFORE UPDATE ON public.sports_coach_profiles
      FOR EACH ROW EXECUTE FUNCTION public.sports_specialist_profile_touch_updated_at();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='sports_referee_profile_audit' AND tgrelid='public.sports_referee_profiles'::regclass AND NOT tgisinternal) THEN
    CREATE TRIGGER sports_referee_profile_audit AFTER INSERT OR UPDATE ON public.sports_referee_profiles
      FOR EACH ROW EXECUTE FUNCTION public.sports_specialist_profile_audit('referee');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='sports_referee_profile_touch_updated_at' AND tgrelid='public.sports_referee_profiles'::regclass AND NOT tgisinternal) THEN
    CREATE TRIGGER sports_referee_profile_touch_updated_at BEFORE UPDATE ON public.sports_referee_profiles
      FOR EACH ROW EXECUTE FUNCTION public.sports_specialist_profile_touch_updated_at();
  END IF;
END
$$;

REVOKE ALL ON public.sports_athlete_profiles, public.sports_coach_profiles,
  public.sports_referee_profiles, public.sports_specialist_profile_history FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.sports_athlete_profiles,
  public.sports_coach_profiles, public.sports_referee_profiles TO authenticated;
GRANT SELECT, INSERT ON public.sports_specialist_profile_history TO authenticated;
GRANT ALL ON public.sports_athlete_profiles, public.sports_coach_profiles,
  public.sports_referee_profiles, public.sports_specialist_profile_history TO service_role;

COMMIT;
