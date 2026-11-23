-- Public sports inquiry intake.
-- This is an application-side migration only; it is not applied to any live database.
BEGIN;

CREATE TABLE IF NOT EXISTS public.sports_public_inquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE CASCADE,
  applicant_name text NOT NULL CHECK (length(trim(applicant_name)) BETWEEN 2 AND 120),
  sport_type text NOT NULL CHECK (length(trim(sport_type)) BETWEEN 2 AND 100),
  city text NOT NULL CHECK (length(trim(city)) BETWEEN 2 AND 100),
  contact_phone text NOT NULL CHECK (length(contact_phone) BETWEEN 8 AND 20),
  is_minor boolean NOT NULL DEFAULT false,
  guardian_name text,
  guardian_phone text,
  guardian_consent boolean NOT NULL DEFAULT false,
  contact_consent boolean NOT NULL DEFAULT false CHECK (contact_consent = true),
  phone_fingerprint text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'under_review', 'approved', 'rejected', 'closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  CONSTRAINT sports_public_inquiries_guardian_check CHECK (
    (is_minor = false AND guardian_name IS NULL AND guardian_phone IS NULL AND guardian_consent = false)
    OR
    (is_minor = true AND length(trim(coalesce(guardian_name, ''))) BETWEEN 2 AND 120
      AND length(trim(coalesce(guardian_phone, ''))) BETWEEN 8 AND 20 AND guardian_consent = true)
  )
);

CREATE INDEX IF NOT EXISTS sports_public_inquiries_tenant_status_created_idx
  ON public.sports_public_inquiries(tenant_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS sports_public_inquiries_fingerprint_created_idx
  ON public.sports_public_inquiries(tenant_id, phone_fingerprint, created_at DESC);

ALTER TABLE public.sports_public_inquiries ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.sports_public_inquiries FROM PUBLIC, anon, authenticated;

CREATE POLICY sports_public_inquiries_select_admin
ON public.sports_public_inquiries FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.sports_tenant_memberships m
  WHERE m.tenant_id = sports_public_inquiries.tenant_id
    AND m.user_id = (SELECT auth.uid())
    AND m.status = 'active' AND m.role IN ('owner', 'admin')
));

CREATE POLICY sports_public_inquiries_update_admin
ON public.sports_public_inquiries FOR UPDATE TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.sports_tenant_memberships m
  WHERE m.tenant_id = sports_public_inquiries.tenant_id
    AND m.user_id = (SELECT auth.uid())
    AND m.status = 'active' AND m.role IN ('owner', 'admin')
))
WITH CHECK (EXISTS (
  SELECT 1 FROM public.sports_tenant_memberships m
  WHERE m.tenant_id = sports_public_inquiries.tenant_id
    AND m.user_id = (SELECT auth.uid())
    AND m.status = 'active' AND m.role IN ('owner', 'admin')
));

GRANT SELECT, UPDATE ON TABLE public.sports_public_inquiries TO authenticated;

CREATE OR REPLACE FUNCTION public.submit_sports_public_inquiry(
  p_tenant_slug text,
  p_applicant_name text,
  p_sport_type text,
  p_city text,
  p_contact_phone text,
  p_is_minor boolean,
  p_guardian_name text,
  p_guardian_phone text,
  p_guardian_consent boolean,
  p_contact_consent boolean
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_phone text;
  v_guardian_phone text;
  v_fingerprint text;
  v_tenant_id uuid;
  v_id uuid;
BEGIN
  SELECT id INTO v_tenant_id FROM public.sports_tenants
  WHERE slug = trim(coalesce(p_tenant_slug, '')) AND status = 'active';
  IF v_tenant_id IS NULL THEN
    RAISE EXCEPTION 'public sports tenant is not configured' USING ERRCODE = '22023';
  END IF;

  v_phone := regexp_replace(translate(coalesce(p_contact_phone, ''), '۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩', '01234567890123456789'), '[^0-9+]', '', 'g');
  v_guardian_phone := regexp_replace(translate(coalesce(p_guardian_phone, ''), '۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩', '01234567890123456789'), '[^0-9+]', '', 'g');

  IF length(trim(coalesce(p_applicant_name, ''))) NOT BETWEEN 2 AND 120
    OR length(trim(coalesce(p_sport_type, ''))) NOT BETWEEN 2 AND 100
    OR length(trim(coalesce(p_city, ''))) NOT BETWEEN 2 AND 100
    OR length(v_phone) NOT BETWEEN 8 AND 20
    OR v_phone !~ '^\\+?[0-9]+
  THEN
    RAISE EXCEPTION 'invalid inquiry data' USING ERRCODE = '22023';
  END IF;

  IF coalesce(p_is_minor, false) THEN
    IF length(trim(coalesce(p_guardian_name, ''))) NOT BETWEEN 2 AND 120
      OR length(v_guardian_phone) NOT BETWEEN 8 AND 20
      OR v_guardian_phone !~ '^\\+?[0-9]+
    THEN
      RAISE EXCEPTION 'guardian consent required' USING ERRCODE = '22023';
    END IF;
  ELSE
    IF nullif(trim(coalesce(p_guardian_name, '')), '') IS NOT NULL
      OR nullif(trim(coalesce(v_guardian_phone, '')), '') IS NOT NULL
      OR coalesce(p_guardian_consent, false) IS TRUE
    THEN
      RAISE EXCEPTION 'unexpected guardian data' USING ERRCODE = '22023';
    END IF;
  END IF;

  v_fingerprint := md5(v_tenant_id::text || ':' || v_phone);
  PERFORM pg_advisory_xact_lock(hashtext(v_fingerprint)::bigint);
  IF (
    SELECT count(*) FROM public.sports_public_inquiries
    WHERE tenant_id = v_tenant_id AND phone_fingerprint = v_fingerprint
      AND created_at > now() - interval '24 hours'
  ) >= 3 THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.sports_public_inquiries (
    tenant_id, applicant_name, sport_type, city, contact_phone, is_minor,
    guardian_name, guardian_phone, guardian_consent, contact_consent, phone_fingerprint
  ) VALUES (
    v_tenant_id, trim(p_applicant_name), trim(p_sport_type), trim(p_city), v_phone, coalesce(p_is_minor, false),
    CASE WHEN p_is_minor THEN trim(p_guardian_name) ELSE NULL END,
    CASE WHEN p_is_minor THEN v_guardian_phone ELSE NULL END,
    coalesce(p_guardian_consent, false), p_contact_consent, v_fingerprint
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_sports_public_inquiry(text, text, text, text, text, boolean, text, text, boolean, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_sports_public_inquiry(text, text, text, text, text, boolean, text, text, boolean, boolean)
  TO anon, authenticated;

COMMIT;

    OR coalesce(p_contact_consent, false) IS NOT TRUE
  THEN
    RAISE EXCEPTION 'invalid inquiry data' USING ERRCODE = '22023';
  END IF;

  IF coalesce(p_is_minor, false) THEN
    IF length(trim(coalesce(p_guardian_name, ''))) NOT BETWEEN 2 AND 120
      OR length(v_guardian_phone) NOT BETWEEN 8 AND 20
      OR coalesce(p_guardian_consent, false) IS NOT TRUE
    THEN
      RAISE EXCEPTION 'guardian consent required' USING ERRCODE = '22023';
    END IF;
  ELSE
    IF nullif(trim(coalesce(p_guardian_name, '')), '') IS NOT NULL
      OR nullif(trim(coalesce(v_guardian_phone, '')), '') IS NOT NULL
      OR coalesce(p_guardian_consent, false) IS TRUE
    THEN
      RAISE EXCEPTION 'unexpected guardian data' USING ERRCODE = '22023';
    END IF;
  END IF;

  v_fingerprint := md5(v_phone);
  IF (
    SELECT count(*) FROM public.sports_public_inquiries
    WHERE phone_fingerprint = v_fingerprint
      AND created_at > now() - interval '24 hours'
  ) >= 3 THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.sports_public_inquiries (
    applicant_name, sport_type, city, contact_phone, is_minor,
    guardian_name, guardian_phone, guardian_consent, contact_consent, phone_fingerprint
  ) VALUES (
    trim(p_applicant_name), trim(p_sport_type), trim(p_city), v_phone, coalesce(p_is_minor, false),
    CASE WHEN p_is_minor THEN trim(p_guardian_name) ELSE NULL END,
    CASE WHEN p_is_minor THEN v_guardian_phone ELSE NULL END,
    coalesce(p_guardian_consent, false), p_contact_consent, v_fingerprint
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_sports_public_inquiry(text, text, text, text, boolean, text, text, boolean, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_sports_public_inquiry(text, text, text, text, boolean, text, text, boolean, boolean)
  TO anon, authenticated;

COMMIT;

      OR coalesce(p_guardian_consent, false) IS NOT TRUE
    THEN
      RAISE EXCEPTION 'guardian consent required' USING ERRCODE = '22023';
    END IF;
  ELSE
    IF nullif(trim(coalesce(p_guardian_name, '')), '') IS NOT NULL
      OR nullif(trim(coalesce(v_guardian_phone, '')), '') IS NOT NULL
      OR coalesce(p_guardian_consent, false) IS TRUE
    THEN
      RAISE EXCEPTION 'unexpected guardian data' USING ERRCODE = '22023';
    END IF;
  END IF;

  v_fingerprint := md5(v_phone);
  IF (
    SELECT count(*) FROM public.sports_public_inquiries
    WHERE phone_fingerprint = v_fingerprint
      AND created_at > now() - interval '24 hours'
  ) >= 3 THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.sports_public_inquiries (
    applicant_name, sport_type, city, contact_phone, is_minor,
    guardian_name, guardian_phone, guardian_consent, contact_consent, phone_fingerprint
  ) VALUES (
    trim(p_applicant_name), trim(p_sport_type), trim(p_city), v_phone, coalesce(p_is_minor, false),
    CASE WHEN p_is_minor THEN trim(p_guardian_name) ELSE NULL END,
    CASE WHEN p_is_minor THEN v_guardian_phone ELSE NULL END,
    coalesce(p_guardian_consent, false), p_contact_consent, v_fingerprint
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_sports_public_inquiry(text, text, text, text, boolean, text, text, boolean, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_sports_public_inquiry(text, text, text, text, boolean, text, text, boolean, boolean)
  TO anon, authenticated;

COMMIT;

    OR coalesce(p_contact_consent, false) IS NOT TRUE
  THEN
    RAISE EXCEPTION 'invalid inquiry data' USING ERRCODE = '22023';
  END IF;

  IF coalesce(p_is_minor, false) THEN
    IF length(trim(coalesce(p_guardian_name, ''))) NOT BETWEEN 2 AND 120
      OR length(v_guardian_phone) NOT BETWEEN 8 AND 20
      OR coalesce(p_guardian_consent, false) IS NOT TRUE
    THEN
      RAISE EXCEPTION 'guardian consent required' USING ERRCODE = '22023';
    END IF;
  ELSE
    IF nullif(trim(coalesce(p_guardian_name, '')), '') IS NOT NULL
      OR nullif(trim(coalesce(v_guardian_phone, '')), '') IS NOT NULL
      OR coalesce(p_guardian_consent, false) IS TRUE
    THEN
      RAISE EXCEPTION 'unexpected guardian data' USING ERRCODE = '22023';
    END IF;
  END IF;

  v_fingerprint := md5(v_phone);
  IF (
    SELECT count(*) FROM public.sports_public_inquiries
    WHERE phone_fingerprint = v_fingerprint
      AND created_at > now() - interval '24 hours'
  ) >= 3 THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.sports_public_inquiries (
    applicant_name, sport_type, city, contact_phone, is_minor,
    guardian_name, guardian_phone, guardian_consent, contact_consent, phone_fingerprint
  ) VALUES (
    trim(p_applicant_name), trim(p_sport_type), trim(p_city), v_phone, coalesce(p_is_minor, false),
    CASE WHEN p_is_minor THEN trim(p_guardian_name) ELSE NULL END,
    CASE WHEN p_is_minor THEN v_guardian_phone ELSE NULL END,
    coalesce(p_guardian_consent, false), p_contact_consent, v_fingerprint
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_sports_public_inquiry(text, text, text, text, boolean, text, text, boolean, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_sports_public_inquiry(text, text, text, text, boolean, text, text, boolean, boolean)
  TO anon, authenticated;

COMMIT;
