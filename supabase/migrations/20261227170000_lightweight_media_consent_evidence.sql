-- Lightweight, evidence-backed media consent for all sports and tenants.
-- Signed paper/digital consent is stored privately; manager approval alone is not consent.
BEGIN;

CREATE TABLE IF NOT EXISTS public.sports_member_media_consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  member_id uuid NOT NULL,
  scopes text[] NOT NULL,
  signer_name text NOT NULL CHECK (char_length(trim(signer_name)) BETWEEN 2 AND 150),
  signer_role text NOT NULL CHECK (signer_role IN ('athlete','guardian')),
  signed_on date NOT NULL,
  evidence_path text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','revoked')),
  recorded_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  revoked_by uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
  revoked_at timestamptz,
  CONSTRAINT sports_member_media_consent_scopes_valid CHECK (
    cardinality(scopes) BETWEEN 1 AND 4
    AND scopes <@ ARRAY['public_name','event_photos','profile_photo','honors']::text[]
  ),
  CONSTRAINT sports_member_media_consent_id_tenant_unique UNIQUE (id, tenant_id),
  CONSTRAINT sports_member_media_consent_member_tenant_fk
    FOREIGN KEY (member_id, tenant_id)
    REFERENCES public.sports_members(id, tenant_id) ON DELETE RESTRICT,
  CONSTRAINT sports_member_media_consent_revocation_consistent CHECK (
    (status = 'active' AND revoked_by IS NULL AND revoked_at IS NULL)
    OR (status = 'revoked' AND revoked_by IS NOT NULL AND revoked_at IS NOT NULL)
  ),
  CONSTRAINT sports_member_media_consent_evidence_path_unique UNIQUE (tenant_id, evidence_path)
);

CREATE UNIQUE INDEX IF NOT EXISTS sports_member_media_consents_one_active_idx
  ON public.sports_member_media_consents(tenant_id, member_id)
  WHERE status = 'active';
CREATE INDEX IF NOT EXISTS sports_member_media_consents_member_status_idx
  ON public.sports_member_media_consents(tenant_id, member_id, status, recorded_at DESC);

CREATE TABLE IF NOT EXISTS public.sports_member_media_consent_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  consent_id uuid NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('consent_recorded','consent_revoked')),
  actor_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  event_at timestamptz NOT NULL DEFAULT now(),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  FOREIGN KEY (consent_id, tenant_id)
    REFERENCES public.sports_member_media_consents(id, tenant_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS sports_member_media_consent_events_idx
  ON public.sports_member_media_consent_events(tenant_id, consent_id, event_at);

ALTER TABLE public.sports_member_media_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_member_media_consents FORCE ROW LEVEL SECURITY;
ALTER TABLE public.sports_member_media_consent_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_member_media_consent_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.sports_member_media_consents FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.sports_member_media_consent_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.sports_member_media_consents TO authenticated;
GRANT SELECT ON public.sports_member_media_consent_events TO authenticated;

DROP POLICY IF EXISTS sports_member_media_consents_manager_read ON public.sports_member_media_consents;
CREATE POLICY sports_member_media_consents_manager_read
  ON public.sports_member_media_consents FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships tm
    WHERE tm.tenant_id = sports_member_media_consents.tenant_id
      AND tm.user_id = auth.uid() AND tm.status = 'active'
      AND tm.role IN ('owner','admin')
  ));
DROP POLICY IF EXISTS sports_member_media_consent_events_manager_read ON public.sports_member_media_consent_events;
CREATE POLICY sports_member_media_consent_events_manager_read
  ON public.sports_member_media_consent_events FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships tm
    WHERE tm.tenant_id = sports_member_media_consent_events.tenant_id
      AND tm.user_id = auth.uid() AND tm.status = 'active'
      AND tm.role IN ('owner','admin')
  ));

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('sports-media-consent-evidence','sports-media-consent-evidence',false,8388608,
        ARRAY['application/pdf','image/jpeg','image/png'])
ON CONFLICT (id) DO UPDATE SET
  public=false, file_size_limit=8388608,
  allowed_mime_types=ARRAY['application/pdf','image/jpeg','image/png'];

DROP POLICY IF EXISTS sports_media_consent_evidence_manager_read ON storage.objects;
CREATE POLICY sports_media_consent_evidence_manager_read ON storage.objects
  FOR SELECT TO authenticated USING (
    bucket_id='sports-media-consent-evidence'
    AND EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships tm
      WHERE tm.tenant_id::text=split_part(name,'/',1)
        AND tm.user_id=auth.uid() AND tm.status='active'
        AND tm.role IN ('owner','admin')
    )
  );
DROP POLICY IF EXISTS sports_media_consent_evidence_manager_insert ON storage.objects;
CREATE POLICY sports_media_consent_evidence_manager_insert ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (
    bucket_id='sports-media-consent-evidence'
    AND EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships tm
      WHERE tm.tenant_id::text=split_part(name,'/',1)
        AND tm.user_id=auth.uid() AND tm.status='active'
        AND tm.role IN ('owner','admin')
    )
  );

CREATE OR REPLACE FUNCTION public.record_sports_member_media_consent(
  p_tenant_id uuid,
  p_member_id uuid,
  p_scopes text[],
  p_signer_name text,
  p_signer_role text,
  p_signed_on date,
  p_evidence_path text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_birth_date date;
  v_consent_id uuid;
BEGIN
  IF v_actor IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships tm
    JOIN public.sports_tenants t ON t.id=tm.tenant_id
    WHERE tm.tenant_id=p_tenant_id AND tm.user_id=v_actor
      AND tm.status='active' AND t.status='active'
      AND tm.role IN ('owner','admin')
  ) THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='Active tenant manager permission required';
  END IF;

  IF p_scopes IS NULL OR cardinality(p_scopes) NOT BETWEEN 1 AND 4
     OR NOT (p_scopes <@ ARRAY['public_name','event_photos','profile_photo','honors']::text[])
     OR cardinality(ARRAY(SELECT DISTINCT unnest(p_scopes))) <> cardinality(p_scopes) THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='Invalid media consent scopes';
  END IF;
  IF p_signer_name IS NULL OR char_length(trim(p_signer_name)) NOT BETWEEN 2 AND 150
     OR p_signer_role IS NULL OR p_signer_role NOT IN ('athlete','guardian') OR p_signed_on IS NULL
     OR p_signed_on > current_date OR p_evidence_path IS NULL
     OR p_evidence_path NOT LIKE p_tenant_id::text || '/' || p_member_id::text || '/%'
     OR p_evidence_path !~* '[.](pdf|jpg|jpeg|png)    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='Signed consent evidence details are invalid';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM storage.objects o
    WHERE o.bucket_id='sports-media-consent-evidence'
      AND o.name=p_evidence_path
  ) THEN
    RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='Uploaded signed consent evidence file was not found';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.sports_members m
    WHERE m.id=p_member_id AND m.tenant_id=p_tenant_id
      AND m.status='active' AND m.merged_into_member_id IS NULL
  ) THEN
    RAISE EXCEPTION USING ERRCODE='P0002', MESSAGE='Active canonical member not found';
  END IF;

  SELECT p.birth_date INTO v_birth_date
  FROM public.sports_member_private p WHERE p.member_id=p_member_id;

  IF (v_birth_date IS NULL OR v_birth_date > (current_date - interval '18 years')::date)
     AND p_signer_role <> 'guardian' THEN
    RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='Guardian signature is required for a minor or unknown age';
  END IF;
  IF v_birth_date IS NOT NULL
     AND v_birth_date <= (current_date - interval '18 years')::date
     AND p_signer_role <> 'athlete' THEN
    RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='Adult member consent must be signed by the athlete';
  END IF;

  INSERT INTO public.sports_member_media_consents
    (tenant_id,member_id,scopes,signer_name,signer_role,signed_on,evidence_path,recorded_by)
  VALUES
    (p_tenant_id,p_member_id,p_scopes,trim(p_signer_name),p_signer_role,p_signed_on,p_evidence_path,v_actor)
  RETURNING id INTO v_consent_id;

  INSERT INTO public.sports_member_media_consent_events
    (tenant_id,consent_id,event_type,actor_user_id,details)
  VALUES
    (p_tenant_id,v_consent_id,'consent_recorded',v_actor,
     jsonb_build_object('scopes',p_scopes,'signer_role',p_signer_role,'signed_on',p_signed_on));

  RETURN v_consent_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.revoke_sports_member_media_consent(
  p_tenant_id uuid, p_consent_id uuid
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public
AS $$
DECLARE v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships tm
    JOIN public.sports_tenants t ON t.id=tm.tenant_id
    WHERE tm.tenant_id=p_tenant_id AND tm.user_id=v_actor
      AND tm.status='active' AND t.status='active'
      AND tm.role IN ('owner','admin')
  ) THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='Active tenant manager permission required';
  END IF;

  UPDATE public.sports_member_media_consents
  SET status='revoked',revoked_by=v_actor,revoked_at=now()
  WHERE id=p_consent_id AND tenant_id=p_tenant_id AND status='active';
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE='P0002', MESSAGE='Active media consent not found';
  END IF;

  INSERT INTO public.sports_member_media_consent_events
    (tenant_id,consent_id,event_type,actor_user_id)
  VALUES (p_tenant_id,p_consent_id,'consent_revoked',v_actor);

  -- Revoke publication of profile photo immediately; private evidence is retained.
  UPDATE public.sports_member_public_profiles mp
  SET consent_status='revoked',is_public=false,guardian_consent_confirmed=false,
      consent_confirmed_at=NULL,updated_at=now(),updated_by=v_actor
  WHERE mp.tenant_id=p_tenant_id AND mp.member_id=(
    SELECT c.member_id FROM public.sports_member_media_consents c
    WHERE c.id=p_consent_id AND c.tenant_id=p_tenant_id
  );

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.record_sports_member_media_consent(uuid,uuid,text[],text,text,date,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.revoke_sports_member_media_consent(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.record_sports_member_media_consent(uuid,uuid,text[],text,text,date,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_sports_member_media_consent(uuid,uuid) TO authenticated;

-- The DB publication gate now accepts minors only when a current signed record
-- exists for the exact publication scope and was signed by a guardian.
CREATE OR REPLACE FUNCTION public.enforce_minor_public_profile_guardian_gate()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public
AS $$
DECLARE v_birth_date date;
BEGIN
  IF NEW.is_public IS NOT TRUE THEN RETURN NEW; END IF;
  SELECT p.birth_date INTO v_birth_date
  FROM public.sports_member_private p WHERE p.member_id=NEW.member_id;

  IF NOT EXISTS (
    SELECT 1 FROM public.sports_member_media_consents c
    WHERE c.tenant_id=NEW.tenant_id AND c.member_id=NEW.member_id
      AND c.status='active' AND c.evidence_path IS NOT NULL
      AND 'profile_photo'=ANY(c.scopes)
      AND CASE
        WHEN v_birth_date IS NULL OR v_birth_date > (current_date - interval '18 years')::date
          THEN c.signer_role='guardian' AND NEW.guardian_consent_required IS TRUE
               AND NEW.guardian_consent_confirmed IS TRUE
        ELSE c.signer_role='athlete'
      END
  ) THEN
    RAISE EXCEPTION USING ERRCODE='23514',
      MESSAGE='Profile publication requires current signed profile-photo consent evidence';
  END IF;
  RETURN NEW;
END;
$$;

-- Public result name and profile photo are independently scoped.
CREATE OR REPLACE FUNCTION public.get_public_sports_feed_v2(p_tenant_slug text)
RETURNS TABLE(
  item_type text, item_id uuid, event_id uuid, title text, sport_type text,
  event_date timestamptz, location text, score numeric, rank integer,
  published_at timestamptz, member_name text, photo_path text,
  medal_type text, category_label text
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public
AS $$
  SELECT 'event'::text,e.id,e.id,e.title,e.sport_type,e.event_date,
         e.location,NULL::numeric,NULL::integer,e.published_at,
         NULL::text,NULL::text,NULL::text,NULL::text
  FROM public.sports_events e
  JOIN public.sports_tenants t ON t.id=e.tenant_id
  WHERE t.slug=trim(coalesce(p_tenant_slug,'')) AND t.status='active'
    AND e.status<>'cancelled' AND e.is_public=true
  UNION ALL
  SELECT 'result'::text,r.id,e.id,e.title,e.sport_type,e.event_date,
         e.location,r.score,r.rank,r.published_at,
         CASE WHEN mp.consent_status='approved' AND mp.is_public
           AND EXISTS (
             SELECT 1 FROM public.sports_member_media_consents c
             WHERE c.tenant_id=r.tenant_id AND c.member_id=r.member_id
               AND c.status='active' AND 'public_name'=ANY(c.scopes)
               AND (p.birth_date <= (current_date - interval '18 years')::date
                 AND c.signer_role='athlete'
                 OR (p.birth_date IS NULL OR p.birth_date > (current_date - interval '18 years')::date)
                 AND c.signer_role='guardian')
           ) THEN sm.full_name ELSE NULL END,
         CASE WHEN mp.consent_status='approved' AND mp.is_public
           AND (NOT mp.guardian_consent_required OR mp.guardian_consent_confirmed)
           AND EXISTS (
             SELECT 1 FROM public.sports_member_media_consents c
             WHERE c.tenant_id=r.tenant_id AND c.member_id=r.member_id
               AND c.status='active' AND 'profile_photo'=ANY(c.scopes)
               AND (p.birth_date <= (current_date - interval '18 years')::date
                 AND c.signer_role='athlete'
                 OR (p.birth_date IS NULL OR p.birth_date > (current_date - interval '18 years')::date)
                 AND c.signer_role='guardian')
           ) THEN mp.photo_path ELSE NULL END,
         CASE r.rank WHEN 1 THEN 'gold' WHEN 2 THEN 'silver'
           WHEN 3 THEN 'bronze' ELSE NULL END,
         r.category_label
  FROM public.sports_results r
  JOIN public.sports_events e ON e.id=r.event_id AND e.tenant_id=r.tenant_id
  JOIN public.sports_tenants t ON t.id=r.tenant_id
  LEFT JOIN public.sports_members sm ON sm.id=r.member_id AND sm.tenant_id=r.tenant_id
  LEFT JOIN public.sports_member_private p ON p.member_id=r.member_id
  LEFT JOIN public.sports_member_public_profiles mp ON mp.member_id=r.member_id AND mp.tenant_id=r.tenant_id
  WHERE t.slug=trim(coalesce(p_tenant_slug,'')) AND t.status='active'
    AND r.status='active' AND r.approval_status='approved' AND r.is_public=true
    AND e.status='completed' AND e.is_public=true
  ORDER BY published_at DESC NULLS LAST
  LIMIT 100;
$$;
REVOKE ALL ON FUNCTION public.get_public_sports_feed_v2(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_sports_feed_v2(text) TO anon,authenticated;

COMMIT;
 THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='Signed consent evidence details are invalid';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM storage.objects o
    WHERE o.bucket_id='sports-media-consent-evidence'
      AND o.name=p_evidence_path
  ) THEN
    RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='Uploaded signed consent evidence file was not found';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.sports_members m
    WHERE m.id=p_member_id AND m.tenant_id=p_tenant_id
      AND m.status='active' AND m.merged_into_member_id IS NULL
  ) THEN
    RAISE EXCEPTION USING ERRCODE='P0002', MESSAGE='Active canonical member not found';
  END IF;

  SELECT p.birth_date INTO v_birth_date
  FROM public.sports_member_private p WHERE p.member_id=p_member_id;

  IF (v_birth_date IS NULL OR v_birth_date > (current_date - interval '18 years')::date)
     AND p_signer_role <> 'guardian' THEN
    RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='Guardian signature is required for a minor or unknown age';
  END IF;
  IF v_birth_date IS NOT NULL
     AND v_birth_date <= (current_date - interval '18 years')::date
     AND p_signer_role <> 'athlete' THEN
    RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='Adult member consent must be signed by the athlete';
  END IF;

  INSERT INTO public.sports_member_media_consents
    (tenant_id,member_id,scopes,signer_name,signer_role,signed_on,evidence_path,recorded_by)
  VALUES
    (p_tenant_id,p_member_id,p_scopes,trim(p_signer_name),p_signer_role,p_signed_on,p_evidence_path,v_actor)
  RETURNING id INTO v_consent_id;

  INSERT INTO public.sports_member_media_consent_events
    (tenant_id,consent_id,event_type,actor_user_id,details)
  VALUES
    (p_tenant_id,v_consent_id,'consent_recorded',v_actor,
     jsonb_build_object('scopes',p_scopes,'signer_role',p_signer_role,'signed_on',p_signed_on));

  RETURN v_consent_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.revoke_sports_member_media_consent(
  p_tenant_id uuid, p_consent_id uuid
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public
AS $$
DECLARE v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships tm
    JOIN public.sports_tenants t ON t.id=tm.tenant_id
    WHERE tm.tenant_id=p_tenant_id AND tm.user_id=v_actor
      AND tm.status='active' AND t.status='active'
      AND tm.role IN ('owner','admin')
  ) THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='Active tenant manager permission required';
  END IF;

  UPDATE public.sports_member_media_consents
  SET status='revoked',revoked_by=v_actor,revoked_at=now()
  WHERE id=p_consent_id AND tenant_id=p_tenant_id AND status='active';
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE='P0002', MESSAGE='Active media consent not found';
  END IF;

  INSERT INTO public.sports_member_media_consent_events
    (tenant_id,consent_id,event_type,actor_user_id)
  VALUES (p_tenant_id,p_consent_id,'consent_revoked',v_actor);

  -- Revoke publication of profile photo immediately; private evidence is retained.
  UPDATE public.sports_member_public_profiles mp
  SET consent_status='revoked',is_public=false,guardian_consent_confirmed=false,
      consent_confirmed_at=NULL,updated_at=now(),updated_by=v_actor
  WHERE mp.tenant_id=p_tenant_id AND mp.member_id=(
    SELECT c.member_id FROM public.sports_member_media_consents c
    WHERE c.id=p_consent_id AND c.tenant_id=p_tenant_id
  );

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.record_sports_member_media_consent(uuid,uuid,text[],text,text,date,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.revoke_sports_member_media_consent(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.record_sports_member_media_consent(uuid,uuid,text[],text,text,date,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_sports_member_media_consent(uuid,uuid) TO authenticated;

-- The DB publication gate now accepts minors only when a current signed record
-- exists for the exact publication scope and was signed by a guardian.
CREATE OR REPLACE FUNCTION public.enforce_minor_public_profile_guardian_gate()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public
AS $$
DECLARE v_birth_date date;
BEGIN
  IF NEW.is_public IS NOT TRUE THEN RETURN NEW; END IF;
  SELECT p.birth_date INTO v_birth_date
  FROM public.sports_member_private p WHERE p.member_id=NEW.member_id;

  IF NOT EXISTS (
    SELECT 1 FROM public.sports_member_media_consents c
    WHERE c.tenant_id=NEW.tenant_id AND c.member_id=NEW.member_id
      AND c.status='active' AND c.evidence_path IS NOT NULL
      AND 'profile_photo'=ANY(c.scopes)
      AND CASE
        WHEN v_birth_date IS NULL OR v_birth_date > (current_date - interval '18 years')::date
          THEN c.signer_role='guardian' AND NEW.guardian_consent_required IS TRUE
               AND NEW.guardian_consent_confirmed IS TRUE
        ELSE c.signer_role='athlete'
      END
  ) THEN
    RAISE EXCEPTION USING ERRCODE='23514',
      MESSAGE='Profile publication requires current signed profile-photo consent evidence';
  END IF;
  RETURN NEW;
END;
$$;

-- Public result name and profile photo are independently scoped.
CREATE OR REPLACE FUNCTION public.get_public_sports_feed_v2(p_tenant_slug text)
RETURNS TABLE(
  item_type text, item_id uuid, event_id uuid, title text, sport_type text,
  event_date timestamptz, location text, score numeric, rank integer,
  published_at timestamptz, member_name text, photo_path text,
  medal_type text, category_label text
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public
AS $$
  SELECT 'event'::text,e.id,e.id,e.title,e.sport_type,e.event_date,
         e.location,NULL::numeric,NULL::integer,e.published_at,
         NULL::text,NULL::text,NULL::text,NULL::text
  FROM public.sports_events e
  JOIN public.sports_tenants t ON t.id=e.tenant_id
  WHERE t.slug=trim(coalesce(p_tenant_slug,'')) AND t.status='active'
    AND e.status<>'cancelled' AND e.is_public=true
  UNION ALL
  SELECT 'result'::text,r.id,e.id,e.title,e.sport_type,e.event_date,
         e.location,r.score,r.rank,r.published_at,
         CASE WHEN mp.consent_status='approved' AND mp.is_public
           AND EXISTS (
             SELECT 1 FROM public.sports_member_media_consents c
             WHERE c.tenant_id=r.tenant_id AND c.member_id=r.member_id
               AND c.status='active' AND 'public_name'=ANY(c.scopes)
               AND (p.birth_date <= (current_date - interval '18 years')::date
                 AND c.signer_role='athlete'
                 OR (p.birth_date IS NULL OR p.birth_date > (current_date - interval '18 years')::date)
                 AND c.signer_role='guardian')
           ) THEN sm.full_name ELSE NULL END,
         CASE WHEN mp.consent_status='approved' AND mp.is_public
           AND (NOT mp.guardian_consent_required OR mp.guardian_consent_confirmed)
           AND EXISTS (
             SELECT 1 FROM public.sports_member_media_consents c
             WHERE c.tenant_id=r.tenant_id AND c.member_id=r.member_id
               AND c.status='active' AND 'profile_photo'=ANY(c.scopes)
               AND (p.birth_date IS NULL OR p.birth_date > (current_date - interval '18 years')::date
                 AND c.signer_role='guardian')
           ) THEN mp.photo_path ELSE NULL END,
         CASE r.rank WHEN 1 THEN 'gold' WHEN 2 THEN 'silver'
           WHEN 3 THEN 'bronze' ELSE NULL END,
         r.category_label
  FROM public.sports_results r
  JOIN public.sports_events e ON e.id=r.event_id AND e.tenant_id=r.tenant_id
  JOIN public.sports_tenants t ON t.id=r.tenant_id
  LEFT JOIN public.sports_members sm ON sm.id=r.member_id AND sm.tenant_id=r.tenant_id
  LEFT JOIN public.sports_member_private p ON p.member_id=r.member_id
  LEFT JOIN public.sports_member_public_profiles mp ON mp.member_id=r.member_id AND mp.tenant_id=r.tenant_id
  WHERE t.slug=trim(coalesce(p_tenant_slug,'')) AND t.status='active'
    AND r.status='active' AND r.approval_status='approved' AND r.is_public=true
    AND e.status='completed' AND e.is_public=true
  ORDER BY published_at DESC NULLS LAST
  LIMIT 100;
$$;
REVOKE ALL ON FUNCTION public.get_public_sports_feed_v2(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_sports_feed_v2(text) TO anon,authenticated;

COMMIT;
 THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='Signed consent evidence details are invalid';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM storage.objects o
    WHERE o.bucket_id='sports-media-consent-evidence'
      AND o.name=p_evidence_path
  ) THEN
    RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='Uploaded signed consent evidence file was not found';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.sports_members m
    WHERE m.id=p_member_id AND m.tenant_id=p_tenant_id
      AND m.status='active' AND m.merged_into_member_id IS NULL
  ) THEN
    RAISE EXCEPTION USING ERRCODE='P0002', MESSAGE='Active canonical member not found';
  END IF;

  SELECT p.birth_date INTO v_birth_date
  FROM public.sports_member_private p WHERE p.member_id=p_member_id;

  IF (v_birth_date IS NULL OR v_birth_date > (current_date - interval '18 years')::date)
     AND p_signer_role <> 'guardian' THEN
    RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='Guardian signature is required for a minor or unknown age';
  END IF;
  IF v_birth_date IS NOT NULL
     AND v_birth_date <= (current_date - interval '18 years')::date
     AND p_signer_role <> 'athlete' THEN
    RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='Adult member consent must be signed by the athlete';
  END IF;

  INSERT INTO public.sports_member_media_consents
    (tenant_id,member_id,scopes,signer_name,signer_role,signed_on,evidence_path,recorded_by)
  VALUES
    (p_tenant_id,p_member_id,p_scopes,trim(p_signer_name),p_signer_role,p_signed_on,p_evidence_path,v_actor)
  RETURNING id INTO v_consent_id;

  INSERT INTO public.sports_member_media_consent_events
    (tenant_id,consent_id,event_type,actor_user_id,details)
  VALUES
    (p_tenant_id,v_consent_id,'consent_recorded',v_actor,
     jsonb_build_object('scopes',p_scopes,'signer_role',p_signer_role,'signed_on',p_signed_on));

  RETURN v_consent_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.revoke_sports_member_media_consent(
  p_tenant_id uuid, p_consent_id uuid
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public
AS $$
DECLARE v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships tm
    JOIN public.sports_tenants t ON t.id=tm.tenant_id
    WHERE tm.tenant_id=p_tenant_id AND tm.user_id=v_actor
      AND tm.status='active' AND t.status='active'
      AND tm.role IN ('owner','admin')
  ) THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='Active tenant manager permission required';
  END IF;

  UPDATE public.sports_member_media_consents
  SET status='revoked',revoked_by=v_actor,revoked_at=now()
  WHERE id=p_consent_id AND tenant_id=p_tenant_id AND status='active';
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE='P0002', MESSAGE='Active media consent not found';
  END IF;

  INSERT INTO public.sports_member_media_consent_events
    (tenant_id,consent_id,event_type,actor_user_id)
  VALUES (p_tenant_id,p_consent_id,'consent_revoked',v_actor);

  -- Revoke publication of profile photo immediately; private evidence is retained.
  UPDATE public.sports_member_public_profiles mp
  SET consent_status='revoked',is_public=false,guardian_consent_confirmed=false,
      consent_confirmed_at=NULL,updated_at=now(),updated_by=v_actor
  WHERE mp.tenant_id=p_tenant_id AND mp.member_id=(
    SELECT c.member_id FROM public.sports_member_media_consents c
    WHERE c.id=p_consent_id AND c.tenant_id=p_tenant_id
  );

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.record_sports_member_media_consent(uuid,uuid,text[],text,text,date,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.revoke_sports_member_media_consent(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.record_sports_member_media_consent(uuid,uuid,text[],text,text,date,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_sports_member_media_consent(uuid,uuid) TO authenticated;

-- The DB publication gate now accepts minors only when a current signed record
-- exists for the exact publication scope and was signed by a guardian.
CREATE OR REPLACE FUNCTION public.enforce_minor_public_profile_guardian_gate()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public
AS $$
DECLARE v_birth_date date;
BEGIN
  IF NEW.is_public IS NOT TRUE THEN RETURN NEW; END IF;
  SELECT p.birth_date INTO v_birth_date
  FROM public.sports_member_private p WHERE p.member_id=NEW.member_id;

  IF NOT EXISTS (
    SELECT 1 FROM public.sports_member_media_consents c
    WHERE c.tenant_id=NEW.tenant_id AND c.member_id=NEW.member_id
      AND c.status='active' AND c.evidence_path IS NOT NULL
      AND 'profile_photo'=ANY(c.scopes)
      AND CASE
        WHEN v_birth_date IS NULL OR v_birth_date > (current_date - interval '18 years')::date
          THEN c.signer_role='guardian' AND NEW.guardian_consent_required IS TRUE
               AND NEW.guardian_consent_confirmed IS TRUE
        ELSE c.signer_role='athlete'
      END
  ) THEN
    RAISE EXCEPTION USING ERRCODE='23514',
      MESSAGE='Profile publication requires current signed profile-photo consent evidence';
  END IF;
  RETURN NEW;
END;
$$;

-- Public result name and profile photo are independently scoped.
CREATE OR REPLACE FUNCTION public.get_public_sports_feed_v2(p_tenant_slug text)
RETURNS TABLE(
  item_type text, item_id uuid, event_id uuid, title text, sport_type text,
  event_date timestamptz, location text, score numeric, rank integer,
  published_at timestamptz, member_name text, photo_path text,
  medal_type text, category_label text
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public
AS $$
  SELECT 'event'::text,e.id,e.id,e.title,e.sport_type,e.event_date,
         e.location,NULL::numeric,NULL::integer,e.published_at,
         NULL::text,NULL::text,NULL::text,NULL::text
  FROM public.sports_events e
  JOIN public.sports_tenants t ON t.id=e.tenant_id
  WHERE t.slug=trim(coalesce(p_tenant_slug,'')) AND t.status='active'
    AND e.status<>'cancelled' AND e.is_public=true
  UNION ALL
  SELECT 'result'::text,r.id,e.id,e.title,e.sport_type,e.event_date,
         e.location,r.score,r.rank,r.published_at,
         CASE WHEN mp.consent_status='approved' AND mp.is_public
           AND EXISTS (
             SELECT 1 FROM public.sports_member_media_consents c
             WHERE c.tenant_id=r.tenant_id AND c.member_id=r.member_id
               AND c.status='active' AND 'public_name'=ANY(c.scopes)
               AND (p.birth_date <= (current_date - interval '18 years')::date
                 AND c.signer_role='athlete'
                 OR (p.birth_date IS NULL OR p.birth_date > (current_date - interval '18 years')::date)
                 AND c.signer_role='guardian')
           ) THEN sm.full_name ELSE NULL END,
         CASE WHEN mp.consent_status='approved' AND mp.is_public
           AND (NOT mp.guardian_consent_required OR mp.guardian_consent_confirmed)
           AND EXISTS (
             SELECT 1 FROM public.sports_member_media_consents c
             WHERE c.tenant_id=r.tenant_id AND c.member_id=r.member_id
               AND c.status='active' AND 'profile_photo'=ANY(c.scopes)
               AND (p.birth_date IS NULL OR p.birth_date > (current_date - interval '18 years')::date
                 AND c.signer_role='guardian')
           ) THEN mp.photo_path ELSE NULL END,
         CASE r.rank WHEN 1 THEN 'gold' WHEN 2 THEN 'silver'
           WHEN 3 THEN 'bronze' ELSE NULL END,
         r.category_label
  FROM public.sports_results r
  JOIN public.sports_events e ON e.id=r.event_id AND e.tenant_id=r.tenant_id
  JOIN public.sports_tenants t ON t.id=r.tenant_id
  LEFT JOIN public.sports_members sm ON sm.id=r.member_id AND sm.tenant_id=r.tenant_id
  LEFT JOIN public.sports_member_private p ON p.member_id=r.member_id
  LEFT JOIN public.sports_member_public_profiles mp ON mp.member_id=r.member_id AND mp.tenant_id=r.tenant_id
  WHERE t.slug=trim(coalesce(p_tenant_slug,'')) AND t.status='active'
    AND r.status='active' AND r.approval_status='approved' AND r.is_public=true
    AND e.status='completed' AND e.is_public=true
  ORDER BY published_at DESC NULLS LAST
  LIMIT 100;
$$;
REVOKE ALL ON FUNCTION public.get_public_sports_feed_v2(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_sports_feed_v2(text) TO anon,authenticated;

COMMIT;
 THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='Signed consent evidence details are invalid';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM storage.objects o
    WHERE o.bucket_id='sports-media-consent-evidence'
      AND o.name=p_evidence_path
  ) THEN
    RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='Uploaded signed consent evidence file was not found';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.sports_members m
    WHERE m.id=p_member_id AND m.tenant_id=p_tenant_id
      AND m.status='active' AND m.merged_into_member_id IS NULL
  ) THEN
    RAISE EXCEPTION USING ERRCODE='P0002', MESSAGE='Active canonical member not found';
  END IF;

  SELECT p.birth_date INTO v_birth_date
  FROM public.sports_member_private p WHERE p.member_id=p_member_id;

  IF (v_birth_date IS NULL OR v_birth_date > (current_date - interval '18 years')::date)
     AND p_signer_role <> 'guardian' THEN
    RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='Guardian signature is required for a minor or unknown age';
  END IF;
  IF v_birth_date IS NOT NULL
     AND v_birth_date <= (current_date - interval '18 years')::date
     AND p_signer_role <> 'athlete' THEN
    RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='Adult member consent must be signed by the athlete';
  END IF;

  INSERT INTO public.sports_member_media_consents
    (tenant_id,member_id,scopes,signer_name,signer_role,signed_on,evidence_path,recorded_by)
  VALUES
    (p_tenant_id,p_member_id,p_scopes,trim(p_signer_name),p_signer_role,p_signed_on,p_evidence_path,v_actor)
  RETURNING id INTO v_consent_id;

  INSERT INTO public.sports_member_media_consent_events
    (tenant_id,consent_id,event_type,actor_user_id,details)
  VALUES
    (p_tenant_id,v_consent_id,'consent_recorded',v_actor,
     jsonb_build_object('scopes',p_scopes,'signer_role',p_signer_role,'signed_on',p_signed_on));

  RETURN v_consent_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.revoke_sports_member_media_consent(
  p_tenant_id uuid, p_consent_id uuid
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public
AS $$
DECLARE v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships tm
    JOIN public.sports_tenants t ON t.id=tm.tenant_id
    WHERE tm.tenant_id=p_tenant_id AND tm.user_id=v_actor
      AND tm.status='active' AND t.status='active'
      AND tm.role IN ('owner','admin')
  ) THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='Active tenant manager permission required';
  END IF;

  UPDATE public.sports_member_media_consents
  SET status='revoked',revoked_by=v_actor,revoked_at=now()
  WHERE id=p_consent_id AND tenant_id=p_tenant_id AND status='active';
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE='P0002', MESSAGE='Active media consent not found';
  END IF;

  INSERT INTO public.sports_member_media_consent_events
    (tenant_id,consent_id,event_type,actor_user_id)
  VALUES (p_tenant_id,p_consent_id,'consent_revoked',v_actor);

  -- Revoke publication of profile photo immediately; private evidence is retained.
  UPDATE public.sports_member_public_profiles mp
  SET consent_status='revoked',is_public=false,guardian_consent_confirmed=false,
      consent_confirmed_at=NULL,updated_at=now(),updated_by=v_actor
  WHERE mp.tenant_id=p_tenant_id AND mp.member_id=(
    SELECT c.member_id FROM public.sports_member_media_consents c
    WHERE c.id=p_consent_id AND c.tenant_id=p_tenant_id
  );

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.record_sports_member_media_consent(uuid,uuid,text[],text,text,date,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.revoke_sports_member_media_consent(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.record_sports_member_media_consent(uuid,uuid,text[],text,text,date,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_sports_member_media_consent(uuid,uuid) TO authenticated;

-- The DB publication gate now accepts minors only when a current signed record
-- exists for the exact publication scope and was signed by a guardian.
CREATE OR REPLACE FUNCTION public.enforce_minor_public_profile_guardian_gate()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public
AS $$
DECLARE v_birth_date date;
BEGIN
  IF NEW.is_public IS NOT TRUE THEN RETURN NEW; END IF;
  SELECT p.birth_date INTO v_birth_date
  FROM public.sports_member_private p WHERE p.member_id=NEW.member_id;

  IF NOT EXISTS (
    SELECT 1 FROM public.sports_member_media_consents c
    WHERE c.tenant_id=NEW.tenant_id AND c.member_id=NEW.member_id
      AND c.status='active' AND c.evidence_path IS NOT NULL
      AND 'profile_photo'=ANY(c.scopes)
      AND CASE
        WHEN v_birth_date IS NULL OR v_birth_date > (current_date - interval '18 years')::date
          THEN c.signer_role='guardian' AND NEW.guardian_consent_required IS TRUE
               AND NEW.guardian_consent_confirmed IS TRUE
        ELSE c.signer_role='athlete'
      END
  ) THEN
    RAISE EXCEPTION USING ERRCODE='23514',
      MESSAGE='Profile publication requires current signed profile-photo consent evidence';
  END IF;
  RETURN NEW;
END;
$$;

-- Public result name and profile photo are independently scoped.
CREATE OR REPLACE FUNCTION public.get_public_sports_feed_v2(p_tenant_slug text)
RETURNS TABLE(
  item_type text, item_id uuid, event_id uuid, title text, sport_type text,
  event_date timestamptz, location text, score numeric, rank integer,
  published_at timestamptz, member_name text, photo_path text,
  medal_type text, category_label text
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public
AS $$
  SELECT 'event'::text,e.id,e.id,e.title,e.sport_type,e.event_date,
         e.location,NULL::numeric,NULL::integer,e.published_at,
         NULL::text,NULL::text,NULL::text,NULL::text
  FROM public.sports_events e
  JOIN public.sports_tenants t ON t.id=e.tenant_id
  WHERE t.slug=trim(coalesce(p_tenant_slug,'')) AND t.status='active'
    AND e.status<>'cancelled' AND e.is_public=true
  UNION ALL
  SELECT 'result'::text,r.id,e.id,e.title,e.sport_type,e.event_date,
         e.location,r.score,r.rank,r.published_at,
         CASE WHEN mp.consent_status='approved' AND mp.is_public
           AND EXISTS (
             SELECT 1 FROM public.sports_member_media_consents c
             WHERE c.tenant_id=r.tenant_id AND c.member_id=r.member_id
               AND c.status='active' AND 'public_name'=ANY(c.scopes)
               AND (p.birth_date <= (current_date - interval '18 years')::date
                 AND c.signer_role='athlete'
                 OR (p.birth_date IS NULL OR p.birth_date > (current_date - interval '18 years')::date)
                 AND c.signer_role='guardian')
           ) THEN sm.full_name ELSE NULL END,
         CASE WHEN mp.consent_status='approved' AND mp.is_public
           AND (NOT mp.guardian_consent_required OR mp.guardian_consent_confirmed)
           AND EXISTS (
             SELECT 1 FROM public.sports_member_media_consents c
             WHERE c.tenant_id=r.tenant_id AND c.member_id=r.member_id
               AND c.status='active' AND 'profile_photo'=ANY(c.scopes)
               AND (p.birth_date IS NULL OR p.birth_date > (current_date - interval '18 years')::date
                 AND c.signer_role='guardian')
           ) THEN mp.photo_path ELSE NULL END,
         CASE r.rank WHEN 1 THEN 'gold' WHEN 2 THEN 'silver'
           WHEN 3 THEN 'bronze' ELSE NULL END,
         r.category_label
  FROM public.sports_results r
  JOIN public.sports_events e ON e.id=r.event_id AND e.tenant_id=r.tenant_id
  JOIN public.sports_tenants t ON t.id=r.tenant_id
  LEFT JOIN public.sports_members sm ON sm.id=r.member_id AND sm.tenant_id=r.tenant_id
  LEFT JOIN public.sports_member_private p ON p.member_id=r.member_id
  LEFT JOIN public.sports_member_public_profiles mp ON mp.member_id=r.member_id AND mp.tenant_id=r.tenant_id
  WHERE t.slug=trim(coalesce(p_tenant_slug,'')) AND t.status='active'
    AND r.status='active' AND r.approval_status='approved' AND r.is_public=true
    AND e.status='completed' AND e.is_public=true
  ORDER BY published_at DESC NULLS LAST
  LIMIT 100;
$$;
REVOKE ALL ON FUNCTION public.get_public_sports_feed_v2(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_sports_feed_v2(text) TO anon,authenticated;

COMMIT;
