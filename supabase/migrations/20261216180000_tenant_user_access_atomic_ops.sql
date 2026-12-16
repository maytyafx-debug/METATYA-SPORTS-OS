create or replace function public.manage_sports_tenant_membership(
 p_action text,
 p_tenant_id uuid,
 p_actor_user_id uuid,
 p_membership_id uuid default null,
 p_target_user_id uuid default null,
 p_role text default null,
 p_status text default null,
 p_member_id uuid default null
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
   values(p_tenant_id,changed_row.id,p_actor_user_id,p_actor_user_id,'invitation_accepted',target_row.role,changed_row.role,'invited','active');
  return jsonb_build_object('membership',to_jsonb(changed_row));
 end if;

 select role into actor_role from public.sports_tenant_memberships
  where tenant_id=p_tenant_id and user_id=p_actor_user_id and status='active' for update;
 if actor_role is distinct from 'owner' then raise exception 'owner_required'; end if;

 if p_action='invite' then
  if p_target_user_id is null or p_role is null or p_role not in ('admin','registration_manager','content_manager','viewer','referee','coach','staff') then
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
 elsif p_action='invite_member' then
  if p_target_user_id is null or p_member_id is null or p_role is distinct from 'member' then raise exception 'invalid_member_invitation'; end if;
  if not exists(select 1 from public.sports_members where id=p_member_id and tenant_id=p_tenant_id and status='active') then raise exception 'active_member_not_found'; end if;
  if exists(select 1 from public.sports_member_accounts where tenant_id=p_tenant_id and (member_id=p_member_id or user_id=p_target_user_id)) then raise exception 'member_account_already_linked'; end if;
  insert into public.sports_tenant_memberships(tenant_id,user_id,role,status)
   values(p_tenant_id,p_target_user_id,'member','invited') returning * into changed_row;
  insert into public.sports_member_accounts(tenant_id,member_id,user_id,linked_by)
   values(p_tenant_id,p_member_id,p_target_user_id,p_actor_user_id);
  insert into public.sports_tenant_membership_audit(tenant_id,membership_id,actor_user_id,target_user_id,action,new_role,new_status)
   values(p_tenant_id,changed_row.id,p_actor_user_id,p_target_user_id,'invited','member','invited');
  return jsonb_build_object('membership',to_jsonb(changed_row),'member_id',p_member_id);
 elsif p_action='update' then
  select * into target_row from public.sports_tenant_memberships
   where tenant_id=p_tenant_id and id=p_membership_id for update;
  if not found or target_row.user_id=p_actor_user_id or target_row.role='owner' or target_row.status='left' then raise exception 'protected_membership'; end if;
  if p_role is not null and p_role not in ('admin','registration_manager','content_manager','viewer','referee','coach','staff','member') then
   raise exception 'invalid_role';
  end if;
  if p_role='member' and not exists(select 1 from public.sports_member_accounts where tenant_id=p_tenant_id and user_id=target_row.user_id) then
   raise exception 'member_profile_link_required';
  end if;
  if p_role='member' and not exists(select 1 from public.sports_member_accounts where tenant_id=p_tenant_id and user_id=target_row.user_id) then
   raise exception 'member_profile_link_required';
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

revoke all on function public.manage_sports_tenant_membership(text,uuid,uuid,uuid,uuid,text,text,uuid) from public,anon,authenticated;
grant execute on function public.manage_sports_tenant_membership(text,uuid,uuid,uuid,uuid,text,text,uuid) to service_role;

-- Keep API capability checks and database RLS aligned for the new organization roles.
create policy sports_members_select_registration_viewer
 on public.sports_members for select
 using (exists (
  select 1 from public.sports_tenant_memberships m
  where m.tenant_id=sports_members.tenant_id and m.user_id=auth.uid()
   and m.status='active' and m.role in ('registration_manager','viewer')
 ));

create policy sports_members_insert_registration_manager
 on public.sports_members for insert
 with check (exists (
  select 1 from public.sports_tenant_memberships m
  where m.tenant_id=sports_members.tenant_id and m.user_id=auth.uid()
   and m.status='active' and m.role='registration_manager'
 ));

create policy sports_members_update_registration_manager
 on public.sports_members for update
 using (exists (
  select 1 from public.sports_tenant_memberships m
  where m.tenant_id=sports_members.tenant_id and m.user_id=auth.uid()
   and m.status='active' and m.role='registration_manager'
 ))
 with check (exists (
  select 1 from public.sports_tenant_memberships m
  where m.tenant_id=sports_members.tenant_id and m.user_id=auth.uid()
   and m.status='active' and m.role='registration_manager'
 ));

create policy sports_events_select_content_viewer_registration
 on public.sports_events for select
 using (exists (
  select 1 from public.sports_tenant_memberships m
  where m.tenant_id=sports_events.tenant_id and m.user_id=auth.uid()
   and m.status='active' and m.role in ('registration_manager','content_manager','viewer')
 ));

create policy sports_results_select_content_viewer
 on public.sports_results for select
 using (exists (
  select 1 from public.sports_tenant_memberships m
  where m.tenant_id=sports_results.tenant_id and m.user_id=auth.uid()
   and m.status='active' and m.role in ('content_manager','viewer')
 ));

create policy sports_public_announcements_select_content_manager
 on public.sports_public_announcements for select
 using (exists (
  select 1 from public.sports_tenant_memberships m
  join public.sports_tenants t on t.id=m.tenant_id
  where m.tenant_id=sports_public_announcements.tenant_id and m.user_id=auth.uid()
   and m.status='active' and t.status='active' and m.role='content_manager'
 ));

create policy sports_public_announcements_insert_content_manager
 on public.sports_public_announcements for insert
 with check (
  is_public=false and published_at is null and published_by is null and created_by=auth.uid()
  and exists (
   select 1 from public.sports_tenant_memberships m
   join public.sports_tenants t on t.id=m.tenant_id
   where m.tenant_id=sports_public_announcements.tenant_id and m.user_id=auth.uid()
    and m.status='active' and t.status='active' and m.role='content_manager'
  )
 );

create policy sports_public_announcements_update_content_manager
 on public.sports_public_announcements for update
 using (exists (
  select 1 from public.sports_tenant_memberships m
  join public.sports_tenants t on t.id=m.tenant_id
  where m.tenant_id=sports_public_announcements.tenant_id and m.user_id=auth.uid()
   and m.status='active' and t.status='active' and m.role='content_manager'
 ))
 with check (exists (
  select 1 from public.sports_tenant_memberships m
  join public.sports_tenants t on t.id=m.tenant_id
  where m.tenant_id=sports_public_announcements.tenant_id and m.user_id=auth.uid()
   and m.status='active' and t.status='active' and m.role='content_manager'
 ));

create policy sports_honors_registration_manager_select
 on public.sports_honors for select
 using (exists (
  select 1 from public.sports_tenant_memberships m
  where m.tenant_id=sports_honors.tenant_id and m.user_id=auth.uid()
   and m.status='active' and m.role='registration_manager'
 ));

create policy sports_honors_registration_manager_insert
 on public.sports_honors for insert
 with check (exists (
  select 1 from public.sports_tenant_memberships m
  where m.tenant_id=sports_honors.tenant_id and m.user_id=auth.uid()
   and m.status='active' and m.role='registration_manager'
 ));

create policy sports_honors_registration_manager_update
 on public.sports_honors for update
 using (exists (
  select 1 from public.sports_tenant_memberships m
  where m.tenant_id=sports_honors.tenant_id and m.user_id=auth.uid()
   and m.status='active' and m.role='registration_manager'
 ))
 with check (exists (
  select 1 from public.sports_tenant_memberships m
  where m.tenant_id=sports_honors.tenant_id and m.user_id=auth.uid()
   and m.status='active' and m.role='registration_manager'
 ));

create policy sports_competition_registrations_select_registration_manager
 on public.sports_competition_registrations for select
 using (exists (
  select 1 from public.sports_tenant_memberships m
  where m.tenant_id=sports_competition_registrations.tenant_id and m.user_id=auth.uid()
   and m.status='active' and m.role='registration_manager'
 ));

create policy sports_competition_registrations_update_registration_manager
 on public.sports_competition_registrations for update
 using (exists (
  select 1 from public.sports_tenant_memberships m
  where m.tenant_id=sports_competition_registrations.tenant_id and m.user_id=auth.uid()
   and m.status='active' and m.role='registration_manager'
 ))
 with check (exists (
  select 1 from public.sports_tenant_memberships m
  where m.tenant_id=sports_competition_registrations.tenant_id and m.user_id=auth.uid()
   and m.status='active' and m.role='registration_manager'
 ));
