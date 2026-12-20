-- Shared facility inventory, conflict-safe reservation workflow, and reporting indexes.
-- One unified Sports OS: facilities and bookings are tenant-scoped, not sport-specific.
BEGIN;

CREATE TABLE IF NOT EXISTS public.sports_facilities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 160),
  facility_type text NOT NULL DEFAULT 'sports_hall'
    CHECK (facility_type IN ('sports_hall','gym','field','court','pool','other')),
  address text,
  capacity integer CHECK (capacity IS NULL OR capacity > 0),
  description text CHECK (description IS NULL OR length(description) <= 2000),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive','maintenance')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id)
);

CREATE INDEX IF NOT EXISTS sports_facilities_tenant_status_idx
  ON public.sports_facilities(tenant_id, status, name);

CREATE TABLE IF NOT EXISTS public.sports_facility_bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE CASCADE,
  facility_id uuid NOT NULL,
  requested_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 2 AND 180),
  purpose text CHECK (purpose IS NULL OR length(purpose) <= 1000),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  attendee_count integer CHECK (attendee_count IS NULL OR attendee_count > 0),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','approved','rejected','cancelled')),
  decision_note text CHECK (decision_note IS NULL OR length(decision_note) <= 1000),
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sports_facility_bookings_time_check CHECK (ends_at > starts_at),
  CONSTRAINT sports_facility_bookings_facility_fk
    FOREIGN KEY (facility_id, tenant_id)
    REFERENCES public.sports_facilities(id, tenant_id) ON DELETE RESTRICT,
  UNIQUE (id, tenant_id)
);

CREATE INDEX IF NOT EXISTS sports_facility_bookings_tenant_start_idx
  ON public.sports_facility_bookings(tenant_id, starts_at DESC);
CREATE INDEX IF NOT EXISTS sports_facility_bookings_facility_window_idx
  ON public.sports_facility_bookings(facility_id, starts_at, ends_at);
CREATE INDEX IF NOT EXISTS sports_facility_bookings_requester_idx
  ON public.sports_facility_bookings(tenant_id, requested_by, created_at DESC);

CREATE OR REPLACE FUNCTION public.prevent_sports_facility_booking_overlap()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NEW.status = 'approved' THEN
    PERFORM pg_advisory_xact_lock(hashtext(NEW.facility_id::text)::bigint);
    IF EXISTS (
      SELECT 1
      FROM public.sports_facility_bookings b
      WHERE b.facility_id = NEW.facility_id
        AND b.tenant_id = NEW.tenant_id
        AND b.status = 'approved'
        AND b.id <> NEW.id
        AND tstzrange(b.starts_at, b.ends_at, '[)')
            && tstzrange(NEW.starts_at, NEW.ends_at, '[)')
    ) THEN
      RAISE EXCEPTION 'facility booking time overlaps an approved reservation'
        USING ERRCODE = '23P01';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.sports_facilities f
      WHERE f.id = NEW.facility_id AND f.tenant_id = NEW.tenant_id AND f.status = 'active'
    ) THEN
      RAISE EXCEPTION 'facility is not active' USING ERRCODE = '23514';
    END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sports_facility_booking_overlap_guard
  ON public.sports_facility_bookings;
CREATE TRIGGER sports_facility_booking_overlap_guard
BEFORE INSERT OR UPDATE OF facility_id, tenant_id, starts_at, ends_at, status
ON public.sports_facility_bookings
FOR EACH ROW EXECUTE FUNCTION public.prevent_sports_facility_booking_overlap();

ALTER TABLE public.sports_facilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_facilities FORCE ROW LEVEL SECURITY;
ALTER TABLE public.sports_facility_bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_facility_bookings FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS sports_facilities_select_member ON public.sports_facilities;
CREATE POLICY sports_facilities_select_member ON public.sports_facilities
FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.sports_tenant_memberships m
  JOIN public.sports_tenants t ON t.id = m.tenant_id
  WHERE m.tenant_id = sports_facilities.tenant_id
    AND m.user_id = (SELECT auth.uid())
    AND m.status = 'active' AND t.status = 'active'
));

DROP POLICY IF EXISTS sports_facilities_manage_admin ON public.sports_facilities;
CREATE POLICY sports_facilities_manage_admin ON public.sports_facilities
FOR ALL TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.sports_tenant_memberships m
  WHERE m.tenant_id = sports_facilities.tenant_id
    AND m.user_id = (SELECT auth.uid())
    AND m.status = 'active' AND m.role IN ('owner','admin','staff')
))
WITH CHECK (EXISTS (
  SELECT 1 FROM public.sports_tenant_memberships m
  WHERE m.tenant_id = sports_facilities.tenant_id
    AND m.user_id = (SELECT auth.uid())
    AND m.status = 'active' AND m.role IN ('owner','admin','staff')
));

DROP POLICY IF EXISTS sports_facility_bookings_select_own_or_manager ON public.sports_facility_bookings;
CREATE POLICY sports_facility_bookings_select_own_or_manager
ON public.sports_facility_bookings FOR SELECT TO authenticated
USING (
  requested_by = (SELECT auth.uid())
  OR EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id = sports_facility_bookings.tenant_id
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active' AND m.role IN ('owner','admin','staff')
  )
);

DROP POLICY IF EXISTS sports_facility_bookings_insert_member ON public.sports_facility_bookings;
CREATE POLICY sports_facility_bookings_insert_member
ON public.sports_facility_bookings FOR INSERT TO authenticated
WITH CHECK (
  requested_by = (SELECT auth.uid())
  AND status = 'pending'
  AND reviewed_by IS NULL AND reviewed_at IS NULL
  AND EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    JOIN public.sports_tenants t ON t.id = m.tenant_id
    WHERE m.tenant_id = sports_facility_bookings.tenant_id
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active' AND t.status = 'active'
  )
);

DROP POLICY IF EXISTS sports_facility_bookings_update_manager ON public.sports_facility_bookings;
CREATE POLICY sports_facility_bookings_update_manager
ON public.sports_facility_bookings FOR UPDATE TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.sports_tenant_memberships m
  WHERE m.tenant_id = sports_facility_bookings.tenant_id
    AND m.user_id = (SELECT auth.uid())
    AND m.status = 'active' AND m.role IN ('owner','admin','staff')
))
WITH CHECK (EXISTS (
  SELECT 1 FROM public.sports_tenant_memberships m
  WHERE m.tenant_id = sports_facility_bookings.tenant_id
    AND m.user_id = (SELECT auth.uid())
    AND m.status = 'active' AND m.role IN ('owner','admin','staff')
));

REVOKE ALL ON public.sports_facilities, public.sports_facility_bookings FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON public.sports_facilities TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.sports_facility_bookings TO authenticated;
GRANT USAGE ON SCHEMA public TO authenticated;

COMMIT;
