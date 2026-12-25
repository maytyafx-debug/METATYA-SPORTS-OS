-- Manager-only private member contact and identity fields.
-- This is an additive migration; it is not applied to the live Supabase project by this commit.
BEGIN;

ALTER TABLE public.sports_members
  ADD COLUMN IF NOT EXISTS county text
    CHECK (county IS NULL OR char_length(county) <= 100);

-- Preserve previously collected athlete county values when moving the shared member record
-- to the canonical directory field. The RPC below keeps the specialist profile in sync.
DO $county_backfill$
BEGIN
  -- Some installations include the legacy athlete profile table; others do not.
  -- Keep this migration replayable in both shapes without requiring that optional table.
  IF to_regclass('public.sports_athlete_profiles') IS NOT NULL THEN
    EXECUTE $sql$
      UPDATE public.sports_members sm
      SET county = ap.county
      FROM public.sports_athlete_profiles ap
      WHERE ap.member_id = sm.id
        AND ap.tenant_id = sm.tenant_id
        AND sm.county IS NULL
        AND ap.county IS NOT NULL
    $sql$;
  END IF;
END;
$county_backfill$;

CREATE TABLE IF NOT EXISTS public.sports_member_private_identity (
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
  member_id uuid NOT NULL,
  national_id text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  PRIMARY KEY (tenant_id, member_id),
  FOREIGN KEY (member_id, tenant_id)
    REFERENCES public.sports_members(id, tenant_id) ON DELETE RESTRICT,
  CONSTRAINT sports_member_private_identity_national_id_check
    CHECK (national_id IS NULL OR national_id ~ '^[0-9]{10}$')
);

ALTER TABLE public.sports_member_private_identity ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_member_private_identity FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.sports_member_private_identity FROM PUBLIC, anon, authenticated;

CREATE POLICY sports_member_private_identity_manager_only
  ON public.sports_member_private_identity FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships tm
    WHERE tm.tenant_id = sports_member_private_identity.tenant_id
      AND tm.user_id = (SELECT auth.uid())
      AND tm.status = 'active' AND tm.role IN ('owner','admin')
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships tm
    WHERE tm.tenant_id = sports_member_private_identity.tenant_id
      AND tm.user_id = (SELECT auth.uid())
      AND tm.status = 'active' AND tm.role IN ('owner','admin')
  ));

CREATE OR REPLACE FUNCTION public.get_sports_member_private_profile(
  p_member_id uuid,
  p_tenant_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_profile jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships tm
    WHERE tm.tenant_id = p_tenant_id AND tm.user_id = auth.uid()
      AND tm.status = 'active' AND tm.role IN ('owner','admin')
  ) THEN
    RAISE EXCEPTION 'manager access required' USING ERRCODE='42501';
  END IF;

  SELECT jsonb_build_object(
    'phone', sm.phone,
    'county', sm.county,
    'national_id', pi.national_id
  ) INTO v_profile
  FROM public.sports_members sm
  LEFT JOIN public.sports_member_private_identity pi
    ON pi.member_id = sm.id AND pi.tenant_id = sm.tenant_id
  WHERE sm.id = p_member_id AND sm.tenant_id = p_tenant_id;

  IF v_profile IS NULL THEN RAISE EXCEPTION 'member not found' USING ERRCODE='P0002'; END IF;
  RETURN v_profile;
END;
$$;

CREATE OR REPLACE FUNCTION public.save_sports_member_private_profile(
  p_member_id uuid,
  p_tenant_id uuid,
  p_phone text,
  p_county text,
  p_national_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_phone text := nullif(trim(coalesce(p_phone,'')), '');
  v_county text := nullif(trim(coalesce(p_county,'')), '');
  v_national_id text := nullif(trim(coalesce(p_national_id,'')), '');
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships tm
    WHERE tm.tenant_id = p_tenant_id AND tm.user_id = auth.uid()
      AND tm.status = 'active' AND tm.role IN ('owner','admin')
  ) THEN
    RAISE EXCEPTION 'manager access required' USING ERRCODE='42501';
  END IF;
  IF v_phone IS NOT NULL AND char_length(v_phone) > 30 THEN
    RAISE EXCEPTION 'phone is too long' USING ERRCODE='22023';
  END IF;
  IF v_county IS NOT NULL AND char_length(v_county) > 100 THEN
    RAISE EXCEPTION 'county is too long' USING ERRCODE='22023';
  END IF;
  IF v_national_id IS NOT NULL AND v_national_id !~ '^[0-9]{10}$' THEN
    RAISE EXCEPTION 'national ID must contain exactly 10 digits' USING ERRCODE='22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.sports_members sm
    WHERE sm.id = p_member_id AND sm.tenant_id = p_tenant_id
  ) THEN RAISE EXCEPTION 'member not found' USING ERRCODE='P0002'; END IF;

  -- change_reason is introduced by the adjacent member-workflow compatibility migration.
  -- This RPC is called only after the complete migration chain has been replayed.
  UPDATE public.sports_members
  SET phone = v_phone,
      county = v_county,
      change_reason = 'اصلاح اطلاعات خصوصی عضو از پنل مدیریت'
  WHERE id = p_member_id AND tenant_id = p_tenant_id;

  IF to_regclass('public.sports_athlete_profiles') IS NOT NULL THEN
    EXECUTE 'UPDATE public.sports_athlete_profiles SET county = $1 WHERE member_id = $2 AND tenant_id = $3'
      USING v_county, p_member_id, p_tenant_id;
  END IF;

  INSERT INTO public.sports_member_private_identity
    (tenant_id, member_id, national_id, updated_at, updated_by)
  VALUES (p_tenant_id, p_member_id, v_national_id, now(), auth.uid())
  ON CONFLICT (tenant_id, member_id) DO UPDATE
    SET national_id = EXCLUDED.national_id,
        updated_at = now(), updated_by = auth.uid();

  RETURN jsonb_build_object('member_id', p_member_id, 'saved', true);
END;
$$;

REVOKE ALL ON FUNCTION public.get_sports_member_private_profile(uuid,uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.save_sports_member_private_profile(uuid,uuid,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_sports_member_private_profile(uuid,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_sports_member_private_profile(uuid,uuid,text,text,text) TO authenticated;

COMMIT;
