-- Public facility discovery and request intake. Public requests are non-binding
-- and remain separate from authenticated operational bookings.
BEGIN;
ALTER TABLE public.sports_facilities
  ADD COLUMN IF NOT EXISTS is_public boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS public_booking_enabled boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.sports_public_facility_inquiries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
 facility_id uuid NOT NULL REFERENCES public.sports_facilities(id) ON DELETE RESTRICT,
 applicant_name text NOT NULL CHECK (char_length(btrim(applicant_name)) BETWEEN 2 AND 120),
 contact_phone text NOT NULL CHECK (char_length(btrim(contact_phone)) BETWEEN 8 AND 32),
 contact_email text,
 requested_starts_at timestamptz NOT NULL,
 requested_ends_at timestamptz NOT NULL,
 attendee_count integer,
 purpose text,
 privacy_consent boolean NOT NULL DEFAULT false,
 status text NOT NULL DEFAULT 'pending'
   CHECK (status IN ('pending','accepted_for_followup','needs_info','rejected','withdrawn')),
 review_note text,
 reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 reviewed_at timestamptz,
 contact_fingerprint text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT sports_public_facility_inquiries_time_check CHECK (requested_ends_at > requested_starts_at),
 CONSTRAINT sports_public_facility_inquiries_attendee_check CHECK (attendee_count IS NULL OR attendee_count BETWEEN 1 AND 10000),
 CONSTRAINT sports_public_facility_inquiries_email_check CHECK (contact_email IS NULL OR char_length(contact_email) <= 254),
 CONSTRAINT sports_public_facility_inquiries_purpose_check CHECK (purpose IS NULL OR char_length(purpose) <= 1000),
 CONSTRAINT sports_public_facility_inquiries_note_check CHECK (review_note IS NULL OR char_length(review_note) <= 1000)
);
CREATE INDEX IF NOT EXISTS sports_public_facility_inquiries_queue_idx
 ON public.sports_public_facility_inquiries (tenant_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS sports_public_facility_inquiries_facility_time_idx
 ON public.sports_public_facility_inquiries (facility_id,requested_starts_at,requested_ends_at);
CREATE INDEX IF NOT EXISTS sports_public_facility_inquiries_rate_idx
 ON public.sports_public_facility_inquiries (tenant_id,contact_fingerprint,created_at DESC);

ALTER TABLE public.sports_public_facility_inquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_public_facility_inquiries FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.sports_public_facility_inquiries FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.sports_public_facility_inquiries TO authenticated;
GRANT UPDATE (status,review_note,reviewed_by,reviewed_at) ON public.sports_public_facility_inquiries TO authenticated;

DROP POLICY IF EXISTS sports_public_facility_inquiries_manager_select ON public.sports_public_facility_inquiries;
CREATE POLICY sports_public_facility_inquiries_manager_select ON public.sports_public_facility_inquiries
 FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.sports_tenant_memberships m JOIN public.sports_tenants t ON t.id=m.tenant_id WHERE m.tenant_id=sports_public_facility_inquiries.tenant_id AND m.user_id=(SELECT auth.uid()) AND m.status='active' AND t.status='active' AND m.role IN ('owner','admin','staff')));
DROP POLICY IF EXISTS sports_public_facility_inquiries_manager_update ON public.sports_public_facility_inquiries;
CREATE POLICY sports_public_facility_inquiries_manager_update ON public.sports_public_facility_inquiries
 FOR UPDATE TO authenticated
 USING ((SELECT private.has_active_tenant_role(tenant_id,ARRAY['owner','admin','staff']::text[])))
 WITH CHECK (EXISTS (SELECT 1 FROM public.sports_tenant_memberships m JOIN public.sports_tenants t ON t.id=m.tenant_id WHERE m.tenant_id=sports_public_facility_inquiries.tenant_id AND m.user_id=(SELECT auth.uid()) AND m.status='active' AND t.status='active' AND m.role IN ('owner','admin','staff')));

CREATE OR REPLACE FUNCTION public.list_public_sports_facilities(p_tenant_slug text)
RETURNS TABLE(id uuid,name text,facility_type text,address text,capacity integer,description text,public_booking_enabled boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT f.id,f.name::text,f.facility_type::text,f.address::text,f.capacity::integer,f.description::text,f.public_booking_enabled
 FROM public.sports_facilities f JOIN public.sports_tenants t ON t.id=f.tenant_id
 WHERE t.slug=p_tenant_slug AND t.status='active' AND f.status='active' AND f.is_public=true ORDER BY f.name;
$$;

CREATE OR REPLACE FUNCTION public.get_public_sports_facility_availability(p_facility_id uuid,p_starts_at timestamptz,p_ends_at timestamptz)
RETURNS TABLE(starts_at timestamptz,ends_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT b.starts_at,b.ends_at FROM public.sports_facility_bookings b
 JOIN public.sports_facilities f ON f.id=b.facility_id AND f.tenant_id=b.tenant_id
 JOIN public.sports_tenants t ON t.id=f.tenant_id
 WHERE b.facility_id=p_facility_id AND b.status='approved' AND f.status='active'
 AND f.is_public=true AND f.public_booking_enabled=true AND t.status='active'
 AND b.starts_at<p_ends_at AND b.ends_at>p_starts_at ORDER BY b.starts_at;
$$;

CREATE OR REPLACE FUNCTION public.submit_public_sports_facility_inquiry(
 p_tenant_slug text,p_facility_id uuid,p_applicant_name text,p_contact_phone text,p_contact_email text,
 p_starts_at timestamptz,p_ends_at timestamptz,p_attendee_count integer,p_purpose text,p_privacy_consent boolean
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_tenant_id uuid; v_capacity integer; v_fingerprint text; v_id uuid;
BEGIN
 IF p_privacy_consent IS DISTINCT FROM true THEN RAISE EXCEPTION 'privacy consent required' USING ERRCODE='22023'; END IF;
 IF p_applicant_name IS NULL OR char_length(btrim(p_applicant_name)) NOT BETWEEN 2 AND 120
 OR p_contact_phone IS NULL OR char_length(btrim(p_contact_phone)) NOT BETWEEN 8 AND 32
 OR p_starts_at IS NULL OR p_ends_at IS NULL OR p_ends_at<=p_starts_at OR p_starts_at<now()
 OR p_ends_at>p_starts_at+interval '8 hours'
 OR (p_attendee_count IS NOT NULL AND p_attendee_count<1)
 OR (p_contact_email IS NOT NULL AND char_length(p_contact_email)>254)
 OR (p_purpose IS NOT NULL AND char_length(p_purpose)>1000)
 THEN RAISE EXCEPTION 'invalid public facility inquiry' USING ERRCODE='22023'; END IF;
 SELECT t.id,f.capacity INTO v_tenant_id,v_capacity FROM public.sports_tenants t
 JOIN public.sports_facilities f ON f.tenant_id=t.id
 WHERE t.slug=p_tenant_slug AND t.status='active' AND f.id=p_facility_id
 AND f.status='active' AND f.is_public=true AND f.public_booking_enabled=true;
 IF v_tenant_id IS NULL THEN RAISE EXCEPTION 'facility is not publicly bookable' USING ERRCODE='P0002'; END IF;
 IF p_attendee_count IS NOT NULL AND v_capacity IS NOT NULL AND p_attendee_count>v_capacity
 THEN RAISE EXCEPTION 'attendee count exceeds published capacity' USING ERRCODE='22023'; END IF;
 v_fingerprint:=md5(v_tenant_id::text||':'||regexp_replace(p_contact_phone,'[[:space:]]','','g'));
 PERFORM pg_advisory_xact_lock(hashtext(v_tenant_id::text||':'||v_fingerprint));
 IF (SELECT count(*) FROM public.sports_public_facility_inquiries
 WHERE tenant_id=v_tenant_id AND contact_fingerprint=v_fingerprint AND created_at>now()-interval '24 hours')>=3
 THEN RAISE EXCEPTION 'public inquiry rate limit exceeded' USING ERRCODE='54000'; END IF;
 INSERT INTO public.sports_public_facility_inquiries(
 tenant_id,facility_id,applicant_name,contact_phone,contact_email,requested_starts_at,requested_ends_at,
 attendee_count,purpose,privacy_consent,contact_fingerprint
 ) VALUES(v_tenant_id,p_facility_id,btrim(p_applicant_name),btrim(p_contact_phone),nullif(btrim(p_contact_email),''),
 p_starts_at,p_ends_at,p_attendee_count,nullif(btrim(p_purpose),''),true,v_fingerprint) RETURNING id INTO v_id;
 RETURN v_id;
END; $$;

REVOKE ALL ON FUNCTION public.list_public_sports_facilities(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_public_sports_facility_availability(uuid,timestamptz,timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.submit_public_sports_facility_inquiry(text,uuid,text,text,text,timestamptz,timestamptz,integer,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_public_sports_facilities(text) TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_sports_facility_availability(uuid,timestamptz,timestamptz) TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.submit_public_sports_facility_inquiry(text,uuid,text,text,text,timestamptz,timestamptz,integer,text,boolean) TO anon,authenticated;
CREATE TABLE IF NOT EXISTS public.sports_public_facility_inquiry_decisions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
 inquiry_id uuid NOT NULL REFERENCES public.sports_public_facility_inquiries(id) ON DELETE RESTRICT,
 from_status text NOT NULL,
 to_status text NOT NULL,
 review_note text,
 actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sports_public_facility_inquiry_decisions_tenant_idx
 ON public.sports_public_facility_inquiry_decisions (tenant_id,inquiry_id,created_at DESC);
ALTER TABLE public.sports_public_facility_inquiry_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_public_facility_inquiry_decisions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.sports_public_facility_inquiry_decisions FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.sports_public_facility_inquiry_decisions TO service_role;

CREATE OR REPLACE FUNCTION private.audit_public_facility_inquiry_decision()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,private,pg_temp AS $$
BEGIN
 IF NEW.status IS DISTINCT FROM OLD.status THEN
  INSERT INTO public.sports_public_facility_inquiry_decisions(
   tenant_id,inquiry_id,from_status,to_status,review_note,actor_id
  ) VALUES(NEW.tenant_id,NEW.id,OLD.status,NEW.status,NEW.review_note,(SELECT auth.uid()));
 END IF;
 RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS sports_public_facility_inquiry_decision_audit
 ON public.sports_public_facility_inquiries;
CREATE TRIGGER sports_public_facility_inquiry_decision_audit
 AFTER UPDATE OF status ON public.sports_public_facility_inquiries
 FOR EACH ROW EXECUTE FUNCTION private.audit_public_facility_inquiry_decision();

COMMIT;
