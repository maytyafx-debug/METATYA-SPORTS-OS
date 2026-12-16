-- Weekly operating hours, maintenance/closure blocks, and conflict-safe availability.
-- Hours are optional for legacy facilities; once configured, every approved booking
-- must fit the facility's local operating window. All times are stored as timestamptz.
BEGIN;

ALTER TABLE public.sports_facilities
  ADD COLUMN IF NOT EXISTS timezone text NOT NULL DEFAULT 'Asia/Tehran';

CREATE TABLE IF NOT EXISTS public.sports_facility_hours (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE CASCADE,
 facility_id uuid NOT NULL,
 day_of_week smallint NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
 opens_at time,
 closes_at time,
 is_closed boolean NOT NULL DEFAULT false,
 updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT sports_facility_hours_window_check CHECK (
   (is_closed AND opens_at IS NULL AND closes_at IS NULL)
   OR (NOT is_closed AND opens_at IS NOT NULL AND closes_at IS NOT NULL AND opens_at < closes_at)
 ),
 CONSTRAINT sports_facility_hours_facility_fk FOREIGN KEY (facility_id,tenant_id)
   REFERENCES public.sports_facilities(id,tenant_id) ON DELETE CASCADE,
 UNIQUE (facility_id,day_of_week)
);
CREATE INDEX IF NOT EXISTS sports_facility_hours_tenant_idx
 ON public.sports_facility_hours(tenant_id,facility_id,day_of_week);

CREATE TABLE IF NOT EXISTS public.sports_facility_blocks (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE CASCADE,
 facility_id uuid NOT NULL,
 block_type text NOT NULL CHECK (block_type IN ('maintenance','closure','private_event')),
 starts_at timestamptz NOT NULL,
 ends_at timestamptz NOT NULL,
 reason text CHECK (reason IS NULL OR char_length(reason)<=500),
 status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','cancelled')),
 created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT sports_facility_blocks_time_check CHECK (ends_at>starts_at),
 CONSTRAINT sports_facility_blocks_facility_fk FOREIGN KEY (facility_id,tenant_id)
   REFERENCES public.sports_facilities(id,tenant_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS sports_facility_blocks_window_idx
 ON public.sports_facility_blocks(facility_id,starts_at,ends_at) WHERE status='active';

CREATE TABLE IF NOT EXISTS public.sports_facility_block_audit (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
 block_id uuid NOT NULL REFERENCES public.sports_facility_blocks(id) ON DELETE RESTRICT,
 from_status text,
 to_status text NOT NULL,
 block_type text NOT NULL,
 starts_at timestamptz NOT NULL,
 ends_at timestamptz NOT NULL,
 reason text,
 actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sports_facility_block_audit_tenant_idx
 ON public.sports_facility_block_audit(tenant_id,block_id,created_at DESC);

ALTER TABLE public.sports_facility_hours ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_facility_hours FORCE ROW LEVEL SECURITY;
ALTER TABLE public.sports_facility_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_facility_blocks FORCE ROW LEVEL SECURITY;
ALTER TABLE public.sports_facility_block_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_facility_block_audit FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.sports_facility_hours,public.sports_facility_blocks,public.sports_facility_block_audit FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.sports_facility_hours,public.sports_facility_blocks TO authenticated;
GRANT INSERT ON public.sports_facility_blocks TO authenticated;
GRANT UPDATE (status) ON public.sports_facility_blocks TO authenticated;
GRANT SELECT ON public.sports_facility_block_audit TO service_role;

CREATE POLICY sports_facility_hours_manager_all ON public.sports_facility_hours
 FOR ALL TO authenticated
 USING (EXISTS (
  SELECT 1 FROM public.sports_tenant_memberships m
  JOIN public.sports_tenants t ON t.id=m.tenant_id
  WHERE m.tenant_id=sports_facility_hours.tenant_id AND m.user_id=(SELECT auth.uid())
    AND m.status='active' AND t.status='active' AND m.role IN ('owner','admin','staff')
 ))
 WITH CHECK (EXISTS (
  SELECT 1 FROM public.sports_tenant_memberships m
  JOIN public.sports_tenants t ON t.id=m.tenant_id
  WHERE m.tenant_id=sports_facility_hours.tenant_id AND m.user_id=(SELECT auth.uid())
    AND m.status='active' AND t.status='active' AND m.role IN ('owner','admin','staff')
 ));
CREATE POLICY sports_facility_blocks_manager_select ON public.sports_facility_blocks
 FOR SELECT TO authenticated USING (EXISTS (
  SELECT 1 FROM public.sports_tenant_memberships m
  JOIN public.sports_tenants t ON t.id=m.tenant_id
  WHERE m.tenant_id=sports_facility_blocks.tenant_id AND m.user_id=(SELECT auth.uid())
    AND m.status='active' AND t.status='active' AND m.role IN ('owner','admin','staff')
 ));
CREATE POLICY sports_facility_blocks_manager_insert ON public.sports_facility_blocks
 FOR INSERT TO authenticated WITH CHECK (
  created_by=(SELECT auth.uid()) AND status='active'
  AND EXISTS (
  SELECT 1 FROM public.sports_tenant_memberships m
  JOIN public.sports_tenants t ON t.id=m.tenant_id
  WHERE m.tenant_id=sports_facility_blocks.tenant_id AND m.user_id=(SELECT auth.uid())
    AND m.status='active' AND t.status='active' AND m.role IN ('owner','admin','staff')
 )
 );
CREATE POLICY sports_facility_blocks_manager_update ON public.sports_facility_blocks
 FOR UPDATE TO authenticated
 USING (EXISTS (
  SELECT 1 FROM public.sports_tenant_memberships m
  JOIN public.sports_tenants t ON t.id=m.tenant_id
  WHERE m.tenant_id=sports_facility_blocks.tenant_id AND m.user_id=(SELECT auth.uid())
    AND m.status='active' AND t.status='active' AND m.role IN ('owner','admin','staff')
 ))
 WITH CHECK (EXISTS (
  SELECT 1 FROM public.sports_tenant_memberships m
  JOIN public.sports_tenants t ON t.id=m.tenant_id
  WHERE m.tenant_id=sports_facility_blocks.tenant_id AND m.user_id=(SELECT auth.uid())
    AND m.status='active' AND t.status='active' AND m.role IN ('owner','admin','staff')
 ));

CREATE OR REPLACE FUNCTION private.validate_sports_facility_timezone()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_timezone_names WHERE name=NEW.timezone) THEN
  RAISE EXCEPTION 'facility timezone must be a valid IANA timezone' USING ERRCODE='22023';
 END IF;
 RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS sports_facility_timezone_guard ON public.sports_facilities;
CREATE TRIGGER sports_facility_timezone_guard BEFORE INSERT OR UPDATE OF timezone
 ON public.sports_facilities FOR EACH ROW EXECUTE FUNCTION private.validate_sports_facility_timezone();

CREATE OR REPLACE FUNCTION public.set_sports_facility_weekly_hours(
 p_facility_id uuid,p_hours jsonb
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,private
AS $$
DECLARE v_tenant_id uuid; v_count integer; v_distinct integer; v_item jsonb; v_day integer;
        v_open time; v_close time; v_closed boolean;
BEGIN
 SELECT tenant_id INTO v_tenant_id FROM public.sports_facilities WHERE id=p_facility_id;
 IF v_tenant_id IS NULL OR NOT EXISTS (
   SELECT 1 FROM public.sports_tenant_memberships m
   JOIN public.sports_tenants t ON t.id=m.tenant_id
   WHERE m.tenant_id=v_tenant_id AND m.user_id=(SELECT auth.uid())
     AND m.status='active' AND t.status='active' AND m.role IN ('owner','admin','staff')
 ) THEN
   RAISE EXCEPTION 'facility management permission required' USING ERRCODE='42501';
 END IF;
 IF jsonb_typeof(p_hours)<>'array' OR jsonb_array_length(p_hours)<>7 THEN
   RAISE EXCEPTION 'exactly seven weekly day entries are required' USING ERRCODE='22023';
 END IF;
 SELECT count(*),count(DISTINCT (value->>'day_of_week')::integer)
 INTO v_count,v_distinct FROM jsonb_array_elements(p_hours);
 IF v_count<>7 OR v_distinct<>7 THEN
   RAISE EXCEPTION 'weekly hours must contain each weekday exactly once' USING ERRCODE='22023';
 END IF;
 IF EXISTS (
   SELECT 1 FROM jsonb_array_elements(p_hours) x
   WHERE (x->>'day_of_week') IS NULL
      OR (x->>'day_of_week') !~ '^[0-6]$'
      OR (x->>'is_closed') NOT IN ('true','false')
      OR ((x->>'is_closed')='false' AND (
         coalesce(x->>'opens_at','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
         OR coalesce(x->>'closes_at','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
         OR (x->>'opens_at') >= (x->>'closes_at')
      ))
 ) THEN RAISE EXCEPTION 'one or more operating-hour entries are invalid' USING ERRCODE='22023'; END IF;
 DELETE FROM public.sports_facility_hours WHERE facility_id=p_facility_id AND tenant_id=v_tenant_id;
 FOR v_item IN SELECT value FROM jsonb_array_elements(p_hours) LOOP
   v_day:=(v_item->>'day_of_week')::integer;
   v_closed:=(v_item->>'is_closed')::boolean;
   v_open:=CASE WHEN v_closed THEN NULL ELSE (v_item->>'opens_at')::time END;
   v_close:=CASE WHEN v_closed THEN NULL ELSE (v_item->>'closes_at')::time END;
   INSERT INTO public.sports_facility_hours(tenant_id,facility_id,day_of_week,opens_at,closes_at,is_closed,updated_by)
   VALUES(v_tenant_id,p_facility_id,v_day,v_open,v_close,v_closed,auth.uid());
 END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.set_sports_facility_weekly_hours(uuid,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.set_sports_facility_weekly_hours(uuid,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION private.audit_sports_facility_block()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,private AS $$
BEGIN
 INSERT INTO public.sports_facility_block_audit(
  tenant_id,block_id,from_status,to_status,block_type,starts_at,ends_at,reason,actor_id
 ) VALUES(
  NEW.tenant_id,NEW.id,CASE WHEN TG_OP='INSERT' THEN NULL ELSE OLD.status END,
  NEW.status,NEW.block_type,NEW.starts_at,NEW.ends_at,NEW.reason,auth.uid()
 );
 RETURN NEW;
END;
$$;
CREATE OR REPLACE FUNCTION private.touch_sports_facility_block()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN NEW.updated_at:=now(); RETURN NEW; END; $$;
DROP TRIGGER IF EXISTS sports_facility_block_touch_trigger ON public.sports_facility_blocks;
CREATE TRIGGER sports_facility_block_touch_trigger BEFORE UPDATE ON public.sports_facility_blocks
 FOR EACH ROW EXECUTE FUNCTION private.touch_sports_facility_block();
DROP TRIGGER IF EXISTS sports_facility_block_audit_trigger ON public.sports_facility_blocks;
CREATE TRIGGER sports_facility_block_audit_trigger
 AFTER INSERT OR UPDATE OF status,starts_at,ends_at,reason,block_type
 ON public.sports_facility_blocks FOR EACH ROW
 EXECUTE FUNCTION private.audit_sports_facility_block();

CREATE OR REPLACE FUNCTION public.prevent_sports_facility_block_overlap()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF NEW.status='active' THEN
  PERFORM pg_advisory_xact_lock(hashtext(NEW.facility_id::text)::bigint);
  IF EXISTS (
   SELECT 1 FROM public.sports_facility_bookings b
   WHERE b.facility_id=NEW.facility_id AND b.tenant_id=NEW.tenant_id
    AND b.status='approved' AND tstzrange(b.starts_at,b.ends_at,'[)') && tstzrange(NEW.starts_at,NEW.ends_at,'[)')
  ) THEN RAISE EXCEPTION 'facility block overlaps an approved reservation' USING ERRCODE='23P01'; END IF;
 END IF;
 NEW.updated_at:=now();
 RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS sports_facility_block_overlap_guard ON public.sports_facility_blocks;
CREATE TRIGGER sports_facility_block_overlap_guard
 BEFORE INSERT OR UPDATE OF facility_id,tenant_id,starts_at,ends_at,status
 ON public.sports_facility_blocks FOR EACH ROW
 EXECUTE FUNCTION public.prevent_sports_facility_block_overlap();

-- Replace the booking guard so approvals honor operating hours and active closures.
CREATE OR REPLACE FUNCTION public.prevent_sports_facility_booking_overlap()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE v_timezone text; v_start_local timestamp; v_end_local timestamp;
        v_day integer; v_open time; v_close time; v_closed boolean; v_has_hours boolean;
BEGIN
 IF NEW.status='approved' THEN
  PERFORM pg_advisory_xact_lock(hashtext(NEW.facility_id::text)::bigint);
  IF EXISTS (
   SELECT 1 FROM public.sports_facility_bookings b
   WHERE b.facility_id=NEW.facility_id AND b.tenant_id=NEW.tenant_id
    AND b.status='approved' AND b.id<>NEW.id
    AND tstzrange(b.starts_at,b.ends_at,'[)') && tstzrange(NEW.starts_at,NEW.ends_at,'[)')
  ) THEN RAISE EXCEPTION 'facility booking time overlaps an approved reservation' USING ERRCODE='23P01'; END IF;
  IF NOT EXISTS (
   SELECT 1 FROM public.sports_facilities f
   WHERE f.id=NEW.facility_id AND f.tenant_id=NEW.tenant_id AND f.status='active'
  ) THEN RAISE EXCEPTION 'facility is not active' USING ERRCODE='23514'; END IF;
  IF EXISTS (
   SELECT 1 FROM public.sports_facility_blocks x
   WHERE x.facility_id=NEW.facility_id AND x.tenant_id=NEW.tenant_id AND x.status='active'
    AND tstzrange(x.starts_at,x.ends_at,'[)') && tstzrange(NEW.starts_at,NEW.ends_at,'[)')
  ) THEN RAISE EXCEPTION 'facility booking overlaps a maintenance or closure block' USING ERRCODE='23P01'; END IF;
  SELECT f.timezone INTO v_timezone FROM public.sports_facilities f
   WHERE f.id=NEW.facility_id AND f.tenant_id=NEW.tenant_id;
  IF NOT EXISTS(SELECT 1 FROM pg_timezone_names WHERE name=v_timezone) THEN
   RAISE EXCEPTION 'facility timezone is invalid' USING ERRCODE='22023';
  END IF;
  v_start_local:=NEW.starts_at AT TIME ZONE v_timezone;
  v_end_local:=NEW.ends_at AT TIME ZONE v_timezone;
  IF v_start_local::date<>v_end_local::date THEN
   RAISE EXCEPTION 'approved reservations must start and end on the same local date' USING ERRCODE='22023';
  END IF;
  v_day:=extract(dow FROM v_start_local)::integer;
  SELECT h.opens_at,h.closes_at,h.is_closed INTO v_open,v_close,v_closed
   FROM public.sports_facility_hours h
   WHERE h.facility_id=NEW.facility_id AND h.tenant_id=NEW.tenant_id AND h.day_of_week=v_day;
  v_has_hours:=FOUND;
  IF v_has_hours AND (v_closed OR v_open IS NULL OR v_close IS NULL
      OR v_start_local::time<v_open OR v_end_local::time>v_close) THEN
   RAISE EXCEPTION 'reservation is outside facility operating hours' USING ERRCODE='23514';
  END IF;
 END IF;
 NEW.updated_at:=now();
 RETURN NEW;
END;
$$;

-- Public availability returns only busy intervals, never block reasons or booking metadata.
CREATE OR REPLACE FUNCTION public.get_public_sports_facility_availability(
 p_facility_id uuid,p_starts_at timestamptz,p_ends_at timestamptz
) RETURNS TABLE(starts_at timestamptz,ends_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT b.starts_at,b.ends_at FROM public.sports_facility_bookings b
 JOIN public.sports_facilities f ON f.id=b.facility_id AND f.tenant_id=b.tenant_id
 JOIN public.sports_tenants t ON t.id=f.tenant_id AND t.status='active'
 WHERE b.facility_id=p_facility_id AND b.status='approved' AND f.status='active' AND f.is_public=true AND f.public_booking_enabled=true
 AND b.starts_at<p_ends_at AND b.ends_at>p_starts_at
 UNION ALL
 SELECT x.starts_at,x.ends_at FROM public.sports_facility_blocks x
 JOIN public.sports_facilities f ON f.id=x.facility_id AND f.tenant_id=x.tenant_id
 JOIN public.sports_tenants t ON t.id=f.tenant_id AND t.status='active'
 WHERE x.facility_id=p_facility_id AND x.status='active' AND f.status='active' AND f.is_public=true AND f.public_booking_enabled=true
 AND x.starts_at<p_ends_at AND x.ends_at>p_starts_at
 ORDER BY 1;
$$;
REVOKE ALL ON FUNCTION public.get_public_sports_facility_availability(uuid,timestamptz,timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_sports_facility_availability(uuid,timestamptz,timestamptz) TO anon,authenticated;

COMMIT;
