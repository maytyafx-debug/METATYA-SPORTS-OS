-- Redact private contact and birth-date values from specialist profile audit snapshots.
-- This protects future history rows; historical snapshots require a separate reviewed
-- data-retention/redaction operation after inventory and backup verification.
--
-- The trigger writes to specialist history after the caller's profile DML. The
-- authenticated history-table grants are intentionally removed by the privacy
-- hardening chain, so this trigger must execute with its trusted owner privileges.
-- auth.uid() still reads the request JWT identity for accurate actor attribution.
begin;

create or replace function public.sports_specialist_profile_audit()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_old_data jsonb;
  v_new_data jsonb;
  v_private_changed boolean := false;
begin
  if tg_op = 'INSERT' then
    v_new_data := to_jsonb(new) - 'phone' - 'birth_date' - 'membership_number';
    v_private_changed :=
      (to_jsonb(new) ->> 'phone') is not null
      or (to_jsonb(new) ->> 'birth_date') is not null
      or (to_jsonb(new) ->> 'membership_number') is not null;

    if v_private_changed then
      v_new_data := v_new_data || jsonb_build_object('private_fields_present', true);
    end if;

    insert into public.sports_specialist_profile_history
      (tenant_id, profile_type, profile_id, member_id, action, old_data, new_data, changed_by)
    values
      (new.tenant_id, tg_argv[0], new.id, new.member_id, 'create', null, v_new_data, (select auth.uid()));
    return new;
  end if;

  v_old_data := to_jsonb(old) - 'phone' - 'birth_date' - 'membership_number';
  v_new_data := to_jsonb(new) - 'phone' - 'birth_date' - 'membership_number';
  v_private_changed :=
    (to_jsonb(old) ->> 'phone') is distinct from (to_jsonb(new) ->> 'phone')
    or (to_jsonb(old) ->> 'birth_date') is distinct from (to_jsonb(new) ->> 'birth_date')
    or (to_jsonb(old) ->> 'membership_number') is distinct from (to_jsonb(new) ->> 'membership_number');

  if v_private_changed then
    v_old_data := v_old_data || jsonb_build_object('private_fields_changed', true);
    v_new_data := v_new_data || jsonb_build_object('private_fields_changed', true);
  end if;

  insert into public.sports_specialist_profile_history
    (tenant_id, profile_type, profile_id, member_id, action, old_data, new_data, changed_by)
  values
    (new.tenant_id, tg_argv[0], new.id, new.member_id, 'update', v_old_data, v_new_data, (select auth.uid()));

  return new;
end;
$$;

alter function public.sports_specialist_profile_audit() owner to postgres;
revoke all on function public.sports_specialist_profile_audit()
  from public, anon, authenticated, service_role;

commit;
