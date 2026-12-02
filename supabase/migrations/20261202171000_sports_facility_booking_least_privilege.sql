-- Harden booking writes while preserving all operating-hours, timezone, closure,
-- overlap and active-facility guards introduced by earlier migrations.
-- This is a local additive draft; do not apply to a live database without approval.
BEGIN;

CREATE OR REPLACE FUNCTION public.prevent_sports_facility_booking_overlap()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_timezone text;
  v_start_local timestamp;
  v_end_local timestamp;
  v_day integer;
  v_open time;
  v_close time;
  v_closed boolean;
  v_has_hours boolean;
BEGIN
  IF NEW.status = 'approved' THEN
    PERFORM pg_advisory_xact_lock(hashtext(NEW.facility_id::text)::bigint);
  END IF;

  -- Requests may be pending only for a facility that is currently active.
  IF NEW.status IN ('pending', 'approved') AND NOT EXISTS (
    SELECT 1 FROM public.sports_facilities f
    WHERE f.id = NEW.facility_id
      AND f.tenant_id = NEW.tenant_id
      AND f.status = 'active'
  ) THEN
    RAISE EXCEPTION 'facility is not active'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status = 'approved' THEN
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

    IF EXISTS (
      SELECT 1
      FROM public.sports_facility_blocks x
      WHERE x.facility_id = NEW.facility_id
        AND x.tenant_id = NEW.tenant_id
        AND x.status = 'active'
        AND tstzrange(x.starts_at, x.ends_at, '[)')
            && tstzrange(NEW.starts_at, NEW.ends_at, '[)')
    ) THEN
      RAISE EXCEPTION 'facility booking overlaps a maintenance or closure block'
        USING ERRCODE = '23P01';
    END IF;

    SELECT f.timezone INTO v_timezone
    FROM public.sports_facilities f
    WHERE f.id = NEW.facility_id
      AND f.tenant_id = NEW.tenant_id;

    IF NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = v_timezone) THEN
      RAISE EXCEPTION 'facility timezone is invalid'
        USING ERRCODE = '22023';
    END IF;

    v_start_local := NEW.starts_at AT TIME ZONE v_timezone;
    v_end_local := NEW.ends_at AT TIME ZONE v_timezone;
    IF v_start_local::date <> v_end_local::date THEN
      RAISE EXCEPTION 'approved reservations must start and end on the same local date'
        USING ERRCODE = '22023';
    END IF;

    v_day := extract(dow FROM v_start_local)::integer;
    SELECT h.opens_at, h.closes_at, h.is_closed
    INTO v_open, v_close, v_closed
    FROM public.sports_facility_hours h
    WHERE h.facility_id = NEW.facility_id
      AND h.tenant_id = NEW.tenant_id
      AND h.day_of_week = v_day;
    v_has_hours := FOUND;

    IF v_has_hours AND (
      v_closed OR v_open IS NULL OR v_close IS NULL
      OR v_start_local::time < v_open
      OR v_end_local::time > v_close
    ) THEN
      RAISE EXCEPTION 'reservation is outside facility operating hours'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      IF NEW.status NOT IN ('approved', 'rejected', 'cancelled') THEN
        RAISE EXCEPTION 'invalid facility booking decision'
          USING ERRCODE = '23514';
      END IF;
      -- Never trust caller-supplied reviewer identity or timestamp.
      NEW.reviewed_by := auth.uid();
      NEW.reviewed_at := now();
    END IF;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP POLICY IF EXISTS sports_facility_bookings_insert_member
  ON public.sports_facility_bookings;
CREATE POLICY sports_facility_bookings_insert_member
ON public.sports_facility_bookings FOR INSERT TO authenticated
WITH CHECK (
  requested_by = (SELECT auth.uid())
  AND status = 'pending'
  AND reviewed_by IS NULL AND reviewed_at IS NULL
  AND EXISTS (
    SELECT 1
    FROM public.sports_tenant_memberships m
    JOIN public.sports_tenants t ON t.id = m.tenant_id
    WHERE m.tenant_id = sports_facility_bookings.tenant_id
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active' AND t.status = 'active'
  )
  AND EXISTS (
    SELECT 1 FROM public.sports_facilities f
    WHERE f.id = sports_facility_bookings.facility_id
      AND f.tenant_id = sports_facility_bookings.tenant_id
      AND f.status = 'active'
  )
);

DROP POLICY IF EXISTS sports_facility_bookings_update_manager
  ON public.sports_facility_bookings;
CREATE POLICY sports_facility_bookings_update_manager
ON public.sports_facility_bookings FOR UPDATE TO authenticated
USING (
  status = 'pending'
  AND EXISTS (
    SELECT 1
    FROM public.sports_tenant_memberships m
    JOIN public.sports_tenants t ON t.id = m.tenant_id
    WHERE m.tenant_id = sports_facility_bookings.tenant_id
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active' AND t.status = 'active'
      AND m.role IN ('owner','admin','staff')
  )
)
WITH CHECK (
  status IN ('approved','rejected','cancelled')
  AND reviewed_by = (SELECT auth.uid())
  AND reviewed_at IS NOT NULL
  AND EXISTS (
    SELECT 1
    FROM public.sports_tenant_memberships m
    JOIN public.sports_tenants t ON t.id = m.tenant_id
    WHERE m.tenant_id = sports_facility_bookings.tenant_id
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active' AND t.status = 'active'
      AND m.role IN ('owner','admin','staff')
  )
);

REVOKE UPDATE ON public.sports_facility_bookings
  FROM PUBLIC, anon, authenticated;
GRANT UPDATE (status, decision_note)
  ON public.sports_facility_bookings TO authenticated;

COMMIT;
