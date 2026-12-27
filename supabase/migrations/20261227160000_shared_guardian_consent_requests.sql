-- Shared, fail-closed guardian consent request ledger.
-- This migration deliberately does not mark consent as approved or issue a bearer token.
-- A real guardian delivery/identity-verification provider is a prerequisite for approval.
BEGIN;

CREATE TABLE IF NOT EXISTS public.sports_guardian_consent_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  member_id uuid NOT NULL REFERENCES public.sports_members(id) ON DELETE RESTRICT,
  requested_scopes text[] NOT NULL,
  status text NOT NULL DEFAULT 'pending_delivery'
    CHECK (status IN ('pending_delivery', 'cancelled')),
  delivery_status text NOT NULL DEFAULT 'provider_unconfigured'
    CHECK (delivery_status IN ('provider_unconfigured', 'queued', 'sent', 'failed')),
  policy_version text NOT NULL DEFAULT 'guardian-consent-v1',
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  cancelled_by uuid,
  cancelled_at timestamptz,
  cancellation_reason text,
  CONSTRAINT sports_guardian_consent_scopes_valid CHECK (
    cardinality(requested_scopes) BETWEEN 1 AND 3
    AND requested_scopes <@ ARRAY['public_name','photo','honors']::text[]
  ),
  CONSTRAINT sports_guardian_consent_cancel_consistent CHECK (
    (status = 'cancelled' AND cancelled_by IS NOT NULL AND cancelled_at IS NOT NULL)
    OR (status = 'pending_delivery' AND cancelled_by IS NULL AND cancelled_at IS NULL)
  ),
  CONSTRAINT sports_guardian_consent_tenant_member_unique UNIQUE (id, tenant_id)
);

CREATE INDEX IF NOT EXISTS sports_guardian_consent_requests_tenant_member_created_idx
  ON public.sports_guardian_consent_requests (tenant_id, member_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.sports_guardian_consent_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  request_id uuid NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('request_created','request_cancelled')),
  actor_user_id uuid NOT NULL,
  event_at timestamptz NOT NULL DEFAULT now(),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT sports_guardian_consent_events_tenant_request_fk
    FOREIGN KEY (request_id, tenant_id)
    REFERENCES public.sports_guardian_consent_requests(id, tenant_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS sports_guardian_consent_events_request_idx
  ON public.sports_guardian_consent_events (tenant_id, request_id, event_at);

ALTER TABLE public.sports_guardian_consent_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_guardian_consent_requests FORCE ROW LEVEL SECURITY;
ALTER TABLE public.sports_guardian_consent_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_guardian_consent_events FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS sports_guardian_consent_requests_manager_read
  ON public.sports_guardian_consent_requests;
CREATE POLICY sports_guardian_consent_requests_manager_read
  ON public.sports_guardian_consent_requests FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships tm
      WHERE tm.tenant_id = sports_guardian_consent_requests.tenant_id
        AND tm.user_id = auth.uid() AND tm.status = 'active'
        AND tm.role IN ('owner','admin')
    )
  );

DROP POLICY IF EXISTS sports_guardian_consent_events_manager_read
  ON public.sports_guardian_consent_events;
CREATE POLICY sports_guardian_consent_events_manager_read
  ON public.sports_guardian_consent_events FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.sports_tenant_memberships tm
      WHERE tm.tenant_id = sports_guardian_consent_events.tenant_id
        AND tm.user_id = auth.uid() AND tm.status = 'active'
        AND tm.role IN ('owner','admin')
    )
  );

REVOKE ALL ON public.sports_guardian_consent_requests FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.sports_guardian_consent_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.sports_guardian_consent_requests TO authenticated;
GRANT SELECT ON public.sports_guardian_consent_events TO authenticated;

CREATE OR REPLACE FUNCTION public.create_sports_guardian_consent_request(
  p_tenant_id uuid,
  p_member_id uuid,
  p_requested_scopes text[]
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_birth_date date;
  v_request_id uuid;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Authentication required';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships tm
    JOIN public.sports_tenants t ON t.id = tm.tenant_id
    WHERE tm.tenant_id = p_tenant_id AND tm.user_id = v_actor
      AND tm.status = 'active' AND t.status = 'active'
      AND tm.role IN ('owner','admin')
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Tenant manager permission required';
  END IF;

  IF p_requested_scopes IS NULL
     OR cardinality(p_requested_scopes) NOT BETWEEN 1 AND 3
     OR NOT (p_requested_scopes <@ ARRAY['public_name','photo','honors']::text[])
     OR cardinality(ARRAY(SELECT DISTINCT unnest(p_requested_scopes))) <> cardinality(p_requested_scopes) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid consent scopes';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.sports_members m
    WHERE m.id = p_member_id AND m.tenant_id = p_tenant_id
      AND m.status = 'active' AND m.merged_into_member_id IS NULL
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Active canonical member not found';
  END IF;

  SELECT p.birth_date INTO v_birth_date
  FROM public.sports_member_private p
  WHERE p.member_id = p_member_id;

  IF v_birth_date IS NOT NULL
     AND v_birth_date <= (current_date - interval '18 years')::date THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Guardian consent is not required for an adult member';
  END IF;

  INSERT INTO public.sports_guardian_consent_requests
    (tenant_id, member_id, requested_scopes, status, delivery_status, created_by)
  VALUES
    (p_tenant_id, p_member_id, p_requested_scopes, 'pending_delivery', 'provider_unconfigured', v_actor)
  RETURNING id INTO v_request_id;

  INSERT INTO public.sports_guardian_consent_events
    (tenant_id, request_id, event_type, actor_user_id, details)
  VALUES
    (p_tenant_id, v_request_id, 'request_created', v_actor,
     jsonb_build_object('scopes', p_requested_scopes, 'delivery_status', 'provider_unconfigured'));

  RETURN v_request_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_sports_guardian_consent_request(
  p_tenant_id uuid,
  p_request_id uuid,
  p_reason text DEFAULT NULL
) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_request public.sports_guardian_consent_requests%ROWTYPE;
BEGIN
  IF v_actor IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships tm
    JOIN public.sports_tenants t ON t.id = tm.tenant_id
    WHERE tm.tenant_id = p_tenant_id AND tm.user_id = v_actor
      AND tm.status = 'active' AND t.status = 'active'
      AND tm.role IN ('owner','admin')
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Tenant manager permission required';
  END IF;

  IF p_reason IS NOT NULL AND length(trim(p_reason)) > 500 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Cancellation reason is too long';
  END IF;

  SELECT * INTO v_request
  FROM public.sports_guardian_consent_requests
  WHERE id = p_request_id AND tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Consent request not found';
  END IF;
  IF v_request.status <> 'pending_delivery' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Only pending requests can be cancelled';
  END IF;

  UPDATE public.sports_guardian_consent_requests
  SET status = 'cancelled', cancelled_by = v_actor, cancelled_at = now(),
      cancellation_reason = nullif(trim(p_reason), '')
  WHERE id = p_request_id AND tenant_id = p_tenant_id;

  INSERT INTO public.sports_guardian_consent_events
    (tenant_id, request_id, event_type, actor_user_id, details)
  VALUES
    (p_tenant_id, p_request_id, 'request_cancelled', v_actor,
     jsonb_build_object('reason', nullif(trim(p_reason), '')));

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.create_sports_guardian_consent_request(uuid,uuid,text[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancel_sports_guardian_consent_request(uuid,uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_sports_guardian_consent_request(uuid,uuid,text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_sports_guardian_consent_request(uuid,uuid,text) TO authenticated;

COMMIT;
