-- Isolated PostgreSQL assertions for durable member provisioning history.
DO $$
DECLARE
  v_ops regclass := to_regclass('public.sports_member_provisioning_operations');
  v_events regclass := to_regclass('public.sports_member_provisioning_events');
  v_trigger_count integer;
  v_definition text;
BEGIN
  IF v_ops IS NULL OR v_events IS NULL THEN
    RAISE EXCEPTION 'durable provisioning operation tables are missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid=v_ops AND conname='sports_member_provisioning_idempotency_unique'
      AND contype='u'
  ) THEN
    RAISE EXCEPTION 'tenant-scoped idempotency constraint is missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid=v_ops AND conname='sports_member_provisioning_member_tenant_fk'
      AND contype='f'
  ) THEN
    RAISE EXCEPTION 'member-to-tenant composite foreign key is missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname='public' AND indexname='sports_member_provisioning_one_open_per_member_idx'
      AND indexdef LIKE '%WHERE (state <> ''completed''::text)%'
  ) THEN
    RAISE EXCEPTION 'one unresolved provisioning operation per tenant member is not enforced';
  END IF;

  SELECT count(*) INTO v_trigger_count
  FROM pg_trigger
  WHERE tgrelid=v_events AND NOT tgisinternal
    AND tgname='sports_member_provisioning_events_immutable';
  IF v_trigger_count <> 1 THEN
    RAISE EXCEPTION 'append-only event trigger is missing';
  END IF;

  SELECT pg_get_functiondef('public.prevent_sports_member_provisioning_event_mutation()'::regprocedure)
    INTO v_definition;
  IF v_definition NOT LIKE '%append-only%' THEN
    RAISE EXCEPTION 'event mutation guard is not fail-closed';
  END IF;

  IF NOT has_function_privilege('service_role',
       'public.start_sports_member_provisioning_operation(uuid,uuid,uuid,text,uuid)','EXECUTE')
     OR has_function_privilege('anon',
       'public.start_sports_member_provisioning_operation(uuid,uuid,uuid,text,uuid)','EXECUTE')
     OR has_function_privilege('authenticated',
       'public.start_sports_member_provisioning_operation(uuid,uuid,uuid,text,uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'atomic provisioning start RPC grants are incorrect';
  END IF;

  IF NOT has_function_privilege('service_role',
       'public.transition_sports_member_provisioning_operation(uuid,uuid,text,text,uuid,jsonb,uuid,uuid)','EXECUTE')
     OR has_function_privilege('anon',
       'public.transition_sports_member_provisioning_operation(uuid,uuid,text,text,uuid,jsonb,uuid,uuid)','EXECUTE')
     OR has_function_privilege('authenticated',
       'public.transition_sports_member_provisioning_operation(uuid,uuid,text,text,uuid,jsonb,uuid,uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'atomic provisioning transition RPC grants are incorrect';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname='public'
      AND indexname='sports_member_provisioning_invitation_accepted_once_idx'
      AND indexdef LIKE '%WHERE (event_type = ''invitation_accepted''::text)%'
  ) THEN
    RAISE EXCEPTION 'invitation acceptance audit idempotency index is missing';
  END IF;

  IF NOT has_function_privilege('service_role',
       'public.claim_sports_member_provisioning_recovery(uuid,uuid,uuid,uuid)','EXECUTE')
     OR has_function_privilege('anon',
       'public.claim_sports_member_provisioning_recovery(uuid,uuid,uuid,uuid)','EXECUTE')
     OR has_function_privilege('authenticated',
       'public.claim_sports_member_provisioning_recovery(uuid,uuid,uuid,uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'recovery claim RPC grants are incorrect';
  END IF;

  IF NOT has_function_privilege('service_role',
       'public.accept_sports_member_invitation(uuid,uuid)','EXECUTE')
     OR has_function_privilege('anon',
       'public.accept_sports_member_invitation(uuid,uuid)','EXECUTE')
     OR has_function_privilege('authenticated',
       'public.accept_sports_member_invitation(uuid,uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'atomic invitation acceptance RPC grants are incorrect';
  END IF;

  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid=v_ops)
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid=v_events) THEN
    RAISE EXCEPTION 'provisioning tables must have RLS enabled';
  END IF;

  IF has_table_privilege('anon',v_ops,'SELECT')
     OR has_table_privilege('authenticated',v_ops,'SELECT')
     OR has_table_privilege('anon',v_events,'SELECT')
     OR has_table_privilege('authenticated',v_events,'SELECT') THEN
    RAISE EXCEPTION 'provisioning operation data must not be readable by public client roles';
  END IF;

  IF NOT has_table_privilege('service_role',v_ops,'INSERT,UPDATE')
     OR NOT has_table_privilege('service_role',v_events,'INSERT') THEN
    RAISE EXCEPTION 'server service role must be able to write provisioning state and events';
  END IF;
END;
$$;
