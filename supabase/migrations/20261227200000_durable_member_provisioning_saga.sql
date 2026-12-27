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

ALTER TABLE public.sports_member_provisioning_operations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_member_provisioning_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.sports_member_provisioning_operations FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.sports_member_provisioning_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.sports_member_provisioning_operations TO service_role;
GRANT SELECT, INSERT ON public.sports_member_provisioning_events TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.sports_member_provisioning_events_id_seq TO service_role;
REVOKE ALL ON FUNCTION public.prevent_sports_member_provisioning_event_mutation() FROM PUBLIC, anon, authenticated;

COMMIT;
