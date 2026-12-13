-- Applied to live project megbqtoihsuouiaxpifl as set_sports_facility_weekly_hours_owner_admin_only.
-- Only change: the role allow-list is narrowed from ('owner','admin','staff') to ('owner','admin').
-- 'staff' is not a role in the tenant role model (owner, admin, member). Validation logic is unchanged.

CREATE OR REPLACE FUNCTION public.set_sports_facility_weekly_hours(p_facility_id uuid, p_hours jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
DECLARE v_tenant_id uuid; v_count integer; v_distinct integer; v_item jsonb; v_day integer;
        v_open time; v_close time; v_closed boolean;
BEGIN
 SELECT tenant_id INTO v_tenant_id FROM public.sports_facilities WHERE id=p_facility_id;
 IF v_tenant_id IS NULL OR NOT EXISTS (
   SELECT 1 FROM public.sports_tenant_memberships m
   JOIN public.sports_tenants t ON t.id=m.tenant_id
   WHERE m.tenant_id=v_tenant_id AND m.user_id=(SELECT auth.uid())
     AND m.status='active' AND t.status='active' AND m.role IN ('owner','admin')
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
$function$;
