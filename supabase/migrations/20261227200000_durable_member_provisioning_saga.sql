-- Durable, tenant-scoped audit trail for member account provisioning.
-- Auth invitations are external side effects: never delete a shared Auth identity as compensation.
BEGIN;

CREATE TABLE IF NOT EXISTS public.sports_member_provisioning_operations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE CASCADE,
  member_id uuid NOT NULL,
  requested_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  normalized_email text NOT NULL CHECK (normalized_email = lower(trim(normalized_email)) AND length(normalized_email) BETWEEN 3 AND 254),
  idempotency_key uuid NOT NULL,
  auth_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  state text NOT NULL DEFAULT 'started'
    CHECK (state IN ('started','invite_created','membership_created','linked','completed','needs_review')),
  attempts integer NOT NULL DEFAULT 1 CHECK (attempts > 0),
  last_error_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  recovery_claim_token uuid,
  recovery_claimed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  recovery_claim_expires_at timestamptz,
  CONSTRAINT sports_member_provisioning_member_tenant_fk
    FOREIGN KEY (member_id, tenant_id)
    REFERENCES public.sports_members(id, tenant_id) ON DELETE CASCADE,
  CONSTRAINT sports_member_provisioning_idempotency_unique
    UNIQUE (tenant_id, idempotency_key),
  CONSTRAINT sports_member_provisioning_id_tenant_unique
    UNIQUE (id, tenant_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS sports_member_provisioning_one_open_per_member_idx
  ON public.sports_member_provisioning_operations(tenant_id, member_id)
  WHERE state <> 'completed';

CREATE INDEX IF NOT EXISTS sports_member_provisioning_tenant_member_created_idx
  ON public.sports_member_provisioning_operations(tenant_id, member_id, created_at DESC);
CREATE INDEX IF NOT EXISTS sports_member_provisioning_state_updated_idx
  ON public.sports_member_provisioning_operations(state, updated_at);

CREATE TABLE IF NOT EXISTS public.sports_member_provisioning_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  operation_id uuid NOT NULL REFERENCES public.sports_member_provisioning_operations(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (length(trim(event_type)) BETWEEN 2 AND 80),
  from_state text,
  to_state text NOT NULL,
  safe_details jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(safe_details) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sports_member_provisioning_event_operation_tenant_fk
    FOREIGN KEY (operation_id, tenant_id)
    REFERENCES public.sports_member_provisioning_operations(id, tenant_id)
    DEFERRABLE INITIALLY IMMEDIATE
);

CREATE UNIQUE INDEX IF NOT EXISTS sports_member_provisioning_invitation_accepted_once_idx
  ON public.sports_member_provisioning_events(operation_id)
  WHERE event_type='invitation_accepted';

-- Enforce append-only event history even for privileged application paths.
CREATE OR REPLACE FUNCTION public.prevent_sports_member_provisioning_event_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  RAISE EXCEPTION 'provisioning event history is append-only' USING ERRCODE = '55000';
END;
$$;

DROP TRIGGER IF EXISTS sports_member_provisioning_events_immutable
  ON public.sports_member_provisioning_events;
CREATE TRIGGER sports_member_provisioning_events_immutable
  BEFORE UPDATE OR DELETE ON public.sports_member_provisioning_events
  FOR EACH ROW EXECUTE FUNCTION public.prevent_sports_member_provisioning_event_mutation();

CREATE OR REPLACE FUNCTION public.start_sports_member_provisioning_operation(
  p_tenant_id uuid,
  p_member_id uuid,
  p_requested_by uuid,
  p_email text,
  p_idempotency_key uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $start_provisioning$
DECLARE
  v_operation_id uuid;
BEGIN
  INSERT INTO public.sports_member_provisioning_operations
    (tenant_id, member_id, requested_by, normalized_email, idempotency_key, state)
  VALUES
    (p_tenant_id, p_member_id, p_requested_by, lower(trim(p_email)), p_idempotency_key, 'started')
  RETURNING id INTO v_operation_id;

  INSERT INTO public.sports_member_provisioning_events
    (operation_id, tenant_id, actor_id, event_type, from_state, to_state, safe_details)
  VALUES
    (v_operation_id, p_tenant_id, p_requested_by, 'operation_started', NULL, 'started',
     jsonb_build_object('source', 'member_access_ui'));

  RETURN v_operation_id;
END;
$start_provisioning$;


CREATE OR REPLACE FUNCTION public.claim_sports_member_provisioning_recovery(
  p_operation_id uuid,
  p_tenant_id uuid,
  p_actor_id uuid,
  p_claim_token uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $claim_recovery$
DECLARE
  v_claimed_id uuid;
BEGIN
  IF p_claim_token IS NULL OR p_actor_id IS NULL THEN
    RAISE EXCEPTION 'recovery claim identity is required' USING ERRCODE = '22023';
  END IF;

  UPDATE public.sports_member_provisioning_operations
  SET recovery_claim_token = p_claim_token,
      recovery_claimed_by = p_actor_id,
      recovery_claim_expires_at = now() + interval '3 minutes',
      updated_at = now()
  WHERE id = p_operation_id
    AND tenant_id = p_tenant_id
    AND state <> 'completed'
    AND (recovery_claim_expires_at IS NULL OR recovery_claim_expires_at <= now())
  RETURNING id INTO v_claimed_id;

  IF v_claimed_id IS NULL THEN
    RETURN false;
  END IF;

  INSERT INTO public.sports_member_provisioning_events
    (operation_id, tenant_id, actor_id, event_type, from_state, to_state, safe_details)
  VALUES
    (p_operation_id, p_tenant_id, p_actor_id, 'recovery_claimed', NULL, 'claimed',
     jsonb_build_object('lease_seconds', 180));

  RETURN true;
END;
$claim_recovery$;

CREATE OR REPLACE FUNCTION public.transition_sports_member_provisioning_operation(
  p_operation_id uuid,
  p_tenant_id uuid,
  p_expected_state text,
  p_next_state text,
  p_actor_id uuid,
  p_safe_details jsonb DEFAULT '{}'::jsonb,
  p_auth_user_id uuid DEFAULT NULL,
  p_claim_token uuid DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $transition_provisioning$
DECLARE
  v_updated_id uuid;
BEGIN
  IF jsonb_typeof(coalesce(p_safe_details, '{}'::jsonb)) <> 'object' THEN
    RAISE EXCEPTION 'safe details must be a JSON object' USING ERRCODE = '22023';
  END IF;
  IF NOT (
    (p_expected_state = 'started' AND p_next_state IN ('invite_created','needs_review')) OR
    (p_expected_state = 'needs_review' AND p_next_state IN ('invite_created','needs_review')) OR
    (p_expected_state = 'invite_created' AND p_next_state IN ('membership_created','needs_review')) OR
    (p_expected_state = 'membership_created' AND p_next_state IN ('linked','needs_review')) OR
    (p_expected_state = 'linked' AND p_next_state IN ('completed','needs_review'))
  ) THEN
    RAISE EXCEPTION 'invalid provisioning state transition' USING ERRCODE = '22023';
  END IF;

  UPDATE public.sports_member_provisioning_operations
  SET state = p_next_state,
      auth_user_id = coalesce(p_auth_user_id, auth_user_id),
      last_error_code = nullif(p_safe_details->>'error_code', ''),
      updated_at = now(),
      completed_at = CASE WHEN p_next_state = 'completed' THEN now() ELSE completed_at END,
      recovery_claim_token = CASE WHEN p_next_state IN ('completed','needs_review') THEN NULL ELSE recovery_claim_token END,
      recovery_claimed_by = CASE WHEN p_next_state IN ('completed','needs_review') THEN NULL ELSE recovery_claimed_by END,
      recovery_claim_expires_at = CASE WHEN p_next_state IN ('completed','needs_review') THEN NULL ELSE recovery_claim_expires_at END
  WHERE id = p_operation_id
    AND tenant_id = p_tenant_id
    AND state = p_expected_state
    AND (recovery_claim_token IS NULL OR recovery_claim_token = p_claim_token)
  RETURNING id INTO v_updated_id;

  IF v_updated_id IS NULL THEN
    RETURN false;
  END IF;

  INSERT INTO public.sports_member_provisioning_events
    (operation_id, tenant_id, actor_id, event_type, from_state, to_state, safe_details)
  VALUES
    (p_operation_id, p_tenant_id, p_actor_id,
     CASE WHEN p_next_state = 'needs_review' THEN 'manual_review_required' ELSE 'state_transition' END,
     p_expected_state, p_next_state, coalesce(p_safe_details, '{}'::jsonb));

  RETURN true;
END;
$transition_provisioning$;

CREATE OR REPLACE FUNCTION public.accept_sports_member_invitation(
  p_tenant_id uuid,
  p_user_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $accept_invitation$
DECLARE
  v_member_id uuid;
  v_operation_id uuid;
  v_status text;
BEGIN
  SELECT tm.status INTO v_status
  FROM public.sports_tenant_memberships tm
  JOIN public.sports_tenants t ON t.id=tm.tenant_id
  WHERE tm.tenant_id=p_tenant_id
    AND tm.user_id=p_user_id
    AND tm.role='member'
    AND t.status='active'
  FOR UPDATE OF tm;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'invited tenant membership not found' USING ERRCODE='P0002';
  END IF;
  IF v_status NOT IN ('invited','active') THEN
    RAISE EXCEPTION 'tenant membership is not awaiting invitation acceptance' USING ERRCODE='23514';
  END IF;

  SELECT ma.member_id INTO v_member_id
  FROM public.sports_member_accounts ma
  JOIN public.sports_members sm
    ON sm.id=ma.member_id AND sm.tenant_id=ma.tenant_id
  WHERE ma.tenant_id=p_tenant_id
    AND ma.user_id=p_user_id
    AND sm.status <> 'suspended'
    AND sm.merged_into_member_id IS NULL
  LIMIT 1;

  IF v_member_id IS NULL THEN
    RAISE EXCEPTION 'a valid linked member record is required' USING ERRCODE='23514';
  END IF;

  IF v_status='invited' THEN
    UPDATE public.sports_tenant_memberships
    SET status='active'
    WHERE tenant_id=p_tenant_id AND user_id=p_user_id
      AND role='member' AND status='invited';
  END IF;

  SELECT o.id INTO v_operation_id
  FROM public.sports_member_provisioning_operations o
  WHERE o.tenant_id=p_tenant_id
    AND o.member_id=v_member_id
    AND o.auth_user_id=p_user_id
    AND o.state='completed'
  ORDER BY o.completed_at DESC NULLS LAST
  LIMIT 1;

  IF v_operation_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.sports_member_provisioning_events e
    WHERE e.operation_id=v_operation_id
      AND e.event_type='invitation_accepted'
  ) THEN
    INSERT INTO public.sports_member_provisioning_events
      (operation_id,tenant_id,actor_id,event_type,from_state,to_state,safe_details)
    VALUES
      (v_operation_id,p_tenant_id,p_user_id,'invitation_accepted','invited','active','{}'::jsonb);
  END IF;

  RETURN true;
END;
$accept_invitation$;

REVOKE ALL ON FUNCTION public.start_sports_member_provisioning_operation(uuid,uuid,uuid,text,uuid)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.transition_sports_member_provisioning_operation(uuid,uuid,text,text,uuid,jsonb,uuid,uuid)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_sports_member_provisioning_recovery(uuid,uuid,uuid,uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.start_sports_member_provisioning_operation(uuid,uuid,uuid,text,uuid)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.transition_sports_member_provisioning_operation(uuid,uuid,text,text,uuid,jsonb,uuid,uuid)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_sports_member_provisioning_recovery(uuid,uuid,uuid,uuid)
  TO service_role;
REVOKE ALL ON FUNCTION public.accept_sports_member_invitation(uuid,uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accept_sports_member_invitation(uuid,uuid)
  TO service_role;

ALTER TABLE public.sports_member_provisioning_operations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_member_provisioning_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.sports_member_provisioning_operations FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.sports_member_provisioning_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.sports_member_provisioning_operations TO service_role;
GRANT SELECT, INSERT ON public.sports_member_provisioning_events TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.sports_member_provisioning_events_id_seq TO service_role;
REVOKE ALL ON FUNCTION public.prevent_sports_member_provisioning_event_mutation() FROM PUBLIC, anon, authenticated;

COMMIT;
