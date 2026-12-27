-- Shared public federation roster and consent-gated Hall of Fame publication.
-- This migration reuses canonical members, board terms, honors and signed media consent.
BEGIN;

CREATE OR REPLACE FUNCTION public.has_active_member_media_consent(
  p_tenant_id uuid,
  p_member_id uuid,
  p_scope text
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public
AS $$
  SELECT CASE
    WHEN p_scope NOT IN ('public_name','event_photos','profile_photo','honors') THEN false
    ELSE EXISTS (
      SELECT 1
      FROM public.sports_member_media_consents c
      JOIN public.sports_members m
        ON m.id=c.member_id AND m.tenant_id=c.tenant_id
       AND m.status='active' AND m.merged_into_member_id IS NULL
      LEFT JOIN public.sports_member_private p ON p.member_id=c.member_id
      WHERE c.tenant_id=p_tenant_id
        AND c.member_id=p_member_id
        AND c.status='active'
        AND c.evidence_path IS NOT NULL
        AND p_scope=ANY(c.scopes)
        AND CASE
          WHEN p.birth_date IS NULL OR p.birth_date > (current_date - interval '18 years')::date
            THEN c.signer_role='guardian'
          ELSE c.signer_role='athlete'
        END
    )
  END;
$$;
REVOKE ALL ON FUNCTION public.has_active_member_media_consent(uuid,uuid,text) FROM PUBLIC,anon,authenticated;

-- Public board members are sourced only from current, active appointment terms.
-- Names require the dedicated public_name scope in signed media-consent evidence.
CREATE OR REPLACE FUNCTION public.get_public_sports_board(p_tenant_slug text)
RETURNS TABLE(position_title text,full_name text,position_rank integer)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public
AS $$
  SELECT
    p.title,
    m.full_name,
    CASE
      WHEN p.title ~ 'رئیس' AND p.title !~ 'نایب' THEN 1
      WHEN p.title ~ 'نایب' THEN 2
      WHEN p.title ~ 'دبیر' THEN 3
      WHEN p.title ~ 'خزانه' THEN 4
      WHEN p.title ~ 'عضو' THEN 5
      ELSE 10
    END::integer
  FROM public.sports_board_membership_terms bt
  JOIN public.sports_board_positions p
    ON p.id=bt.position_id AND p.tenant_id=bt.tenant_id
  JOIN public.sports_members m
    ON m.id=bt.member_id AND m.tenant_id=bt.tenant_id
  JOIN public.sports_tenants t ON t.id=bt.tenant_id
  WHERE t.slug=trim(coalesce(p_tenant_slug,''))
    AND t.status='active'
    AND bt.end_date IS NULL
    AND bt.start_date <= current_date
    AND p.is_active IS TRUE
    AND m.status='active'
    AND m.merged_into_member_id IS NULL
    AND public.has_active_member_media_consent(bt.tenant_id,m.id,'public_name')
  ORDER BY
    CASE
      WHEN p.title ~ 'رئیس' AND p.title !~ 'نایب' THEN 1
      WHEN p.title ~ 'نایب' THEN 2
      WHEN p.title ~ 'دبیر' THEN 3
      WHEN p.title ~ 'خزانه' THEN 4
      WHEN p.title ~ 'عضو' THEN 5
      ELSE 10
    END,
    bt.start_date DESC,p.title,m.full_name
  LIMIT 50;
$$;
REVOKE ALL ON FUNCTION public.get_public_sports_board(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_sports_board(text) TO anon,authenticated;

-- Public honor rows may remain visible as achievement records, but a person's
-- name and image are disclosed only when the canonical member has active
-- honors-scope evidence. Team images require every linked team member to qualify.
CREATE OR REPLACE FUNCTION public.can_read_public_sports_honor(p_honor_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.sports_honors h
    JOIN public.sports_tenants t ON t.id=h.tenant_id
    WHERE h.id=p_honor_id
      AND t.status='active'
      AND h.is_public IS TRUE
      AND h.is_archived IS FALSE
      AND h.submission_status='approved'
      AND h.consent_status <> 'revoked'
      AND (
        (
          h.subject_kind='team'
          AND EXISTS (
            SELECT 1 FROM public.sports_honor_team_members tm
            WHERE tm.tenant_id=h.tenant_id AND tm.honor_id=h.id
          )
          AND NOT EXISTS (
            SELECT 1 FROM public.sports_honor_team_members tm
            WHERE tm.tenant_id=h.tenant_id AND tm.honor_id=h.id
              AND NOT public.has_active_member_media_consent(tm.tenant_id,tm.member_id,'honors')
          )
        )
        OR (
          h.member_id IS NOT NULL
          AND public.has_active_member_media_consent(h.tenant_id,h.member_id,'honors')
        )
        OR (
          h.member_id IS NULL
          AND h.subject_name IS NULL
          AND h.recipient_display IS NULL
        )
      )
  );
$$;
REVOKE ALL ON FUNCTION public.can_read_public_sports_honor(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_read_public_sports_honor(uuid) TO anon,authenticated;

CREATE OR REPLACE FUNCTION public.can_read_public_sports_honor_image(p_path text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.sports_honors h
    JOIN public.sports_tenants t ON t.id=h.tenant_id
    WHERE h.image_path=p_path
      AND t.status='active'
      AND h.is_public IS TRUE
      AND h.is_archived IS FALSE
      AND h.submission_status='approved'
      AND h.consent_status <> 'revoked'
      AND (
        (
          h.subject_kind='person'
          AND h.member_id IS NOT NULL
          AND public.has_active_member_media_consent(h.tenant_id,h.member_id,'honors')
        )
        OR
        (
          h.subject_kind='person'
          AND h.member_id IS NULL
          AND h.subject_name IS NULL
          AND h.recipient_display IS NULL
        )
        OR
        (
          h.subject_kind='team'
          AND EXISTS (
            SELECT 1 FROM public.sports_honor_team_members tm
            WHERE tm.tenant_id=h.tenant_id AND tm.honor_id=h.id
          )
          AND NOT EXISTS (
            SELECT 1 FROM public.sports_honor_team_members tm
            WHERE tm.tenant_id=h.tenant_id AND tm.honor_id=h.id
              AND NOT public.has_active_member_media_consent(tm.tenant_id,tm.member_id,'honors')
          )
        )
      )
  );
$$;
REVOKE ALL ON FUNCTION public.can_read_public_sports_honor_image(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_read_public_sports_honor_image(text) TO anon,authenticated;

-- Public clients use the scoped RPC; do not expose raw image paths through
-- direct table reads that could bypass the consent-aware image projection.
REVOKE SELECT (
  id,tenant_id,honor_type,title,competition_name,sport_type,achievement_year,
  achievement_level,description,image_path,recipient_display
) ON public.sports_honors FROM anon;

CREATE OR REPLACE FUNCTION public.get_public_sports_honors(p_tenant_slug text)
RETURNS TABLE (
  id uuid, honor_type text, title text, competition_name text, sport_type text,
  achievement_year integer, achievement_level text, description text,
  image_path text, recipient_display text
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public
AS $$
  SELECT
    h.id,h.honor_type,h.title,h.competition_name,h.sport_type,
    h.achievement_year,h.achievement_level,h.description,
    CASE WHEN h.image_path IS NOT NULL
      AND public.can_read_public_sports_honor_image(h.image_path)
      THEN h.image_path ELSE NULL END,
    CASE
      WHEN h.subject_kind='team'
        AND EXISTS (
          SELECT 1 FROM public.sports_honor_team_members tm
          WHERE tm.tenant_id=h.tenant_id AND tm.honor_id=h.id
        )
        AND NOT EXISTS (
          SELECT 1 FROM public.sports_honor_team_members tm
          WHERE tm.tenant_id=h.tenant_id AND tm.honor_id=h.id
            AND NOT public.has_active_member_media_consent(tm.tenant_id,tm.member_id,'honors')
        )
        THEN h.team_name
      WHEN h.member_id IS NOT NULL
        AND public.has_active_member_media_consent(h.tenant_id,h.member_id,'honors')
        THEN m.full_name
      ELSE NULL
    END
  FROM public.sports_honors h
  JOIN public.sports_tenants t ON t.id=h.tenant_id
  LEFT JOIN public.sports_members m
    ON m.id=h.member_id AND m.tenant_id=h.tenant_id
  WHERE t.slug=trim(coalesce(p_tenant_slug,''))
    AND t.status='active'
    AND h.is_public IS TRUE
    AND h.is_archived IS FALSE
    AND h.submission_status='approved'
    AND h.consent_status <> 'revoked'
  ORDER BY h.achievement_year DESC,h.published_at DESC NULLS LAST
  LIMIT 100;
$$;
REVOKE ALL ON FUNCTION public.get_public_sports_honors(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_sports_honors(text) TO anon,authenticated;

-- Keep the alternate public honors RPC on the same publication contract.
CREATE OR REPLACE FUNCTION public.get_public_sports_honors_v2(p_tenant_slug text)
RETURNS TABLE (
  id uuid,title text,sport_type text,description text,image_path text,
  recipient_display text,medal_type text,achievement_date date,achievement_year integer
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public
AS $$
  SELECT
    h.id,h.title,h.sport_type,h.description,
    CASE WHEN h.image_path IS NOT NULL
      AND public.can_read_public_sports_honor_image(h.image_path)
      THEN h.image_path ELSE NULL END,
    CASE
      WHEN h.subject_kind='team'
        AND EXISTS (
          SELECT 1 FROM public.sports_honor_team_members tm
          WHERE tm.tenant_id=h.tenant_id AND tm.honor_id=h.id
        )
        AND NOT EXISTS (
          SELECT 1 FROM public.sports_honor_team_members tm
          WHERE tm.tenant_id=h.tenant_id AND tm.honor_id=h.id
            AND NOT public.has_active_member_media_consent(tm.tenant_id,tm.member_id,'honors')
        )
        THEN h.team_name
      WHEN h.member_id IS NOT NULL
        AND public.has_active_member_media_consent(h.tenant_id,h.member_id,'honors')
        THEN m.full_name
      ELSE NULL
    END,
    h.medal_type,h.achievement_date,h.achievement_year
  FROM public.sports_honors h
  JOIN public.sports_tenants t ON t.id=h.tenant_id
  LEFT JOIN public.sports_members m
    ON m.id=h.member_id AND m.tenant_id=h.tenant_id
  WHERE t.slug=trim(coalesce(p_tenant_slug,''))
    AND t.status='active'
    AND h.is_public IS TRUE
    AND h.is_archived IS FALSE
    AND h.submission_status='approved'
    AND h.consent_status <> 'revoked'
  ORDER BY h.achievement_year DESC,h.published_at DESC NULLS LAST
  LIMIT 100;
$$;
REVOKE ALL ON FUNCTION public.get_public_sports_honors_v2(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_sports_honors_v2(text) TO anon,authenticated;

-- Revoking the honors scope also withdraws individual and affected team
-- honor publications. The underlying records and private evidence are retained.
CREATE OR REPLACE FUNCTION public.revoke_sports_member_media_consent(
  p_tenant_id uuid,p_consent_id uuid
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_member_id uuid;
  v_scopes text[];
BEGIN
  IF v_actor IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships tm
    JOIN public.sports_tenants t ON t.id=tm.tenant_id
    WHERE tm.tenant_id=p_tenant_id AND tm.user_id=v_actor
      AND tm.status='active' AND t.status='active'
      AND tm.role IN ('owner','admin')
  ) THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Active tenant manager permission required';
  END IF;

  UPDATE public.sports_member_media_consents
  SET status='revoked',revoked_by=v_actor,revoked_at=now()
  WHERE id=p_consent_id AND tenant_id=p_tenant_id AND status='active'
  RETURNING member_id,scopes INTO v_member_id,v_scopes;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE='P0002',MESSAGE='Active media consent not found';
  END IF;

  INSERT INTO public.sports_member_media_consent_events
    (tenant_id,consent_id,event_type,actor_user_id)
  VALUES (p_tenant_id,p_consent_id,'consent_revoked',v_actor);

  UPDATE public.sports_member_public_profiles
  SET consent_status='revoked',is_public=false,guardian_consent_confirmed=false,
      consent_confirmed_at=NULL,updated_at=now(),updated_by=v_actor
  WHERE tenant_id=p_tenant_id AND member_id=v_member_id;

  IF 'honors'=ANY(v_scopes) THEN
    UPDATE public.sports_honors h
    SET is_public=false,published_at=NULL,published_by=NULL,updated_at=now()
    WHERE h.tenant_id=p_tenant_id AND h.is_public IS TRUE
      AND (
        h.member_id=v_member_id
        OR EXISTS (
          SELECT 1 FROM public.sports_honor_team_members tm
          WHERE tm.tenant_id=p_tenant_id AND tm.honor_id=h.id
            AND tm.member_id=v_member_id
        )
      );
  END IF;

  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.revoke_sports_member_media_consent(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.revoke_sports_member_media_consent(uuid,uuid) TO authenticated;

COMMIT;
