-- Global federation directory and append-only facility booking decision history.
BEGIN;
CREATE TABLE IF NOT EXISTS public.sports_federation_directory (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 name text NOT NULL CHECK(length(trim(name)) BETWEEN 2 AND 180),
 organization_type text NOT NULL CHECK(organization_type IN ('international_federation','continental_federation','national_federation','olympic_body','official_resource')),
 sport_catalogue_id uuid REFERENCES public.sports_catalogue(id) ON DELETE RESTRICT,
 country_region text CHECK(country_region IS NULL OR length(country_region)<=120),
 description text CHECK(description IS NULL OR length(description)<=1500),
 website_url text CHECK(website_url IS NULL OR (website_url ~ '^https://[^[:space:]]+$' AND length(website_url)<=2048)),
 verification_status text NOT NULL DEFAULT 'unverified' CHECK(verification_status IN ('unverified','verified','needs_review')),
 last_verified_at timestamptz,
 is_active boolean NOT NULL DEFAULT true,
 created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(verification_status<>'verified' OR website_url IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS sports_federation_directory_active_type_idx ON public.sports_federation_directory(is_active,organization_type,name);
CREATE INDEX IF NOT EXISTS sports_federation_directory_sport_idx ON public.sports_federation_directory(sport_catalogue_id) WHERE sport_catalogue_id IS NOT NULL;
ALTER TABLE public.sports_federation_directory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_federation_directory FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sports_federation_directory_read_member ON public.sports_federation_directory;
CREATE POLICY sports_federation_directory_read_member ON public.sports_federation_directory FOR SELECT TO authenticated
USING(EXISTS(SELECT 1 FROM public.sports_tenant_memberships m JOIN public.sports_tenants t ON t.id=m.tenant_id WHERE m.user_id=(SELECT auth.uid()) AND m.status='active' AND t.status='active'));
DROP POLICY IF EXISTS sports_federation_directory_manage_admin ON public.sports_federation_directory;
CREATE POLICY sports_federation_directory_manage_admin ON public.sports_federation_directory FOR ALL TO authenticated
USING(EXISTS(SELECT 1 FROM public.sports_tenant_memberships m JOIN public.sports_tenants t ON t.id=m.tenant_id WHERE m.user_id=(SELECT auth.uid()) AND m.status='active' AND t.status='active' AND m.role IN ('owner','admin')))
WITH CHECK(EXISTS(SELECT 1 FROM public.sports_tenant_memberships m JOIN public.sports_tenants t ON t.id=m.tenant_id WHERE m.user_id=(SELECT auth.uid()) AND m.status='active' AND t.status='active' AND m.role IN ('owner','admin')));
REVOKE ALL ON public.sports_federation_directory FROM PUBLIC,anon;
GRANT SELECT,INSERT,UPDATE ON public.sports_federation_directory TO authenticated;

CREATE TABLE IF NOT EXISTS public.sports_facility_booking_audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 booking_id uuid NOT NULL,
 tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE CASCADE,
 actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 action text NOT NULL CHECK(action IN ('created','status_changed','schedule_changed')),
 from_status text,
 to_status text,
 decision_note text,
 changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sports_facility_booking_audit_booking_idx ON public.sports_facility_booking_audit(tenant_id,booking_id,changed_at DESC);
ALTER TABLE public.sports_facility_booking_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_facility_booking_audit FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sports_facility_booking_audit_read_manager ON public.sports_facility_booking_audit;
CREATE POLICY sports_facility_booking_audit_read_manager ON public.sports_facility_booking_audit FOR SELECT TO authenticated
USING(EXISTS(SELECT 1 FROM public.sports_tenant_memberships m WHERE m.tenant_id=sports_facility_booking_audit.tenant_id AND m.user_id=(SELECT auth.uid()) AND m.status='active' AND m.role IN ('owner','admin','staff')));
REVOKE ALL ON public.sports_facility_booking_audit FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.sports_facility_booking_audit TO authenticated;
REVOKE ALL ON SEQUENCE public.sports_facility_booking_audit_id_seq FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.audit_sports_facility_booking_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE v_action text;
BEGIN
 IF TG_OP='INSERT' THEN
  INSERT INTO public.sports_facility_booking_audit(booking_id,tenant_id,actor_id,action,from_status,to_status,decision_note)
  VALUES(NEW.id,NEW.tenant_id,auth.uid(),'created',NULL,NEW.status,NEW.decision_note);
  RETURN NEW;
 END IF;
 IF OLD.status IS DISTINCT FROM NEW.status THEN v_action:='status_changed';
 ELSIF OLD.facility_id IS DISTINCT FROM NEW.facility_id OR OLD.starts_at IS DISTINCT FROM NEW.starts_at OR OLD.ends_at IS DISTINCT FROM NEW.ends_at THEN v_action:='schedule_changed';
 ELSE RETURN NEW; END IF;
 INSERT INTO public.sports_facility_booking_audit(booking_id,tenant_id,actor_id,action,from_status,to_status,decision_note)
 VALUES(NEW.id,NEW.tenant_id,auth.uid(),v_action,OLD.status,NEW.status,NEW.decision_note);
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS sports_facility_booking_audit_trigger ON public.sports_facility_bookings;
CREATE TRIGGER sports_facility_booking_audit_trigger AFTER INSERT OR UPDATE OF facility_id,starts_at,ends_at,status,decision_note
ON public.sports_facility_bookings FOR EACH ROW EXECUTE FUNCTION public.audit_sports_facility_booking_change();
REVOKE ALL ON FUNCTION public.audit_sports_facility_booking_change() FROM PUBLIC,anon,authenticated;
COMMIT;
