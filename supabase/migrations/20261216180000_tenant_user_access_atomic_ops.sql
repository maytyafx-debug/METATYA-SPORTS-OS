create or replace function public.manage_sports_tenant_membership(
 p_action text,
 p_tenant_id uuid,
 p_actor_user_id uuid,
 p_membership_id uuid default null,
 p_target_user_id uuid default null,
 p_role text default null,
 p_status text default null
) returns jsonb
language plpgsql
security definer
set search_path=public
as $$
declare
 actor_role text;
 target_row public.sports_tenant_memberships%rowtype;
 changed_row public.sports_tenant_memberships%rowtype;
 audit_action text;
begin
 if p_action='accept' then
  select * into target_row from public.sports_tenant_memberships
   where tenant_id=p_tenant_id and user_id=p_actor_user_id for update;
  if not found or target_row.status<>'invited' then raise exception 'invitation_not_found'; end if;
  update public.sports_tenant_memberships set status='active'
   where id=target_row.id and tenant_id=p_tenant_id and user_id=p_actor_user_id and status='invited'
   returning * into changed_row;
  insert into public.sports_tenant_membership_audit(tenant_id,membership_id,actor_user_id,target_user_id,action,old_role,new_role,old_status,new_status)
   values(p_tenant_id,changed_row.id,p_actor_user_id,p_actor_user_id,'reactivated',target_row.role,changed_row.role,'invited','active');
  return jsonb_build_object('membership',to_jsonb(changed_row));
 end if;

 select role into actor_role from public.sports_tenant_memberships
  where tenant_id=p_tenant_id and user_id=p_actor_user_id and status='active' for update;
 if actor_role is distinct from 'owner' then raise exception 'owner_required'; end if;

 if p_action='invite' then
  if p_target_user_id is null or p_role is null or p_role not in ('admin','registration_manager','content_manager','viewer','referee','coach','staff','member') then
   raise exception 'invalid_invitation';
  end if;
  if exists(select 1 from public.sports_tenant_memberships where tenant_id=p_tenant_id and user_id=p_target_user_id) then
   raise exception 'membership_exists';
  end if;
  insert into public.sports_tenant_memberships(tenant_id,user_id,role,status)
   values(p_tenant_id,p_target_user_id,p_role,'invited') returning * into changed_row;
  insert into public.sports_tenant_membership_audit(tenant_id,membership_id,actor_user_id,target_user_id,action,new_role,new_status)
   values(p_tenant_id,changed_row.id,p_actor_user_id,p_target_user_id,'invited',p_role,'invited');
  return jsonb_build_object('membership',to_jsonb(changed_row));
 elsif p_action='update' then
  select * into target_row from public.sports_tenant_memberships
   where tenant_id=p_tenant_id and id=p_membership_id for update;
  if not found or target_row.user_id=p_actor_user_id or target_row.role='owner' or target_row.status='left' then raise exception 'protected_membership'; end if;
  if p_role is not null and p_role not in ('admin','registration_manager','content_manager','viewer','referee','coach','staff','member') then
   raise exception 'invalid_role';
  end if;
  if p_status is not null and p_status not in ('active','suspended','left') then raise exception 'invalid_status'; end if;
  if p_status='active' and target_row.status<>'suspended' then raise exception 'invalid_status_transition'; end if;
  if p_status='suspended' and target_row.status<>'active' then raise exception 'invalid_status_transition'; end if;
  if p_status='left' and target_row.status='left' then raise exception 'invalid_status_transition'; end if;
  update public.sports_tenant_memberships set
   role=coalesce(p_role,role),status=coalesce(p_status,status)
   where id=target_row.id and tenant_id=p_tenant_id returning * into changed_row;
  audit_action:=case
   when p_status='suspended' then 'suspended'
   when p_status='left' then 'access_revoked'
   when p_status='active' then 'reactivated'
   else 'role_changed' end;
  insert into public.sports_tenant_membership_audit(tenant_id,membership_id,actor_user_id,target_user_id,action,old_role,new_role,old_status,new_status)
   values(p_tenant_id,changed_row.id,p_actor_user_id,target_row.user_id,audit_action,target_row.role,changed_row.role,target_row.status,changed_row.status);
  return jsonb_build_object('membership',to_jsonb(changed_row));
 else
  raise exception 'invalid_action';
 end if;
end;
$$;

revoke all on function public.manage_sports_tenant_membership(text,uuid,uuid,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.manage_sports_tenant_membership(text,uuid,uuid,uuid,uuid,text,text) to service_role;
