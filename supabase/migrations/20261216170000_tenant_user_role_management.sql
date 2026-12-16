alter table public.sports_tenant_memberships drop constraint if exists sports_tenant_memberships_role_check;
alter table public.sports_tenant_memberships add constraint sports_tenant_memberships_role_check
 check (role = any (array['owner','admin','registration_manager','content_manager','viewer','referee','coach','staff','member']));

create table if not exists public.sports_tenant_membership_audit (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.sports_tenants(id) on delete cascade,
 membership_id uuid,
 actor_user_id uuid not null references auth.users(id),
 target_user_id uuid,
 action text not null check(action in ('invited','invitation_accepted','role_changed','suspended','reactivated','access_revoked')),
 old_role text,new_role text,old_status text,new_status text,
 created_at timestamptz not null default now()
);
create index if not exists sports_tenant_membership_audit_tenant_created_idx on public.sports_tenant_membership_audit(tenant_id,created_at desc);
alter table public.sports_tenant_membership_audit enable row level security;
revoke all on public.sports_tenant_membership_audit from anon,authenticated;
grant all on public.sports_tenant_membership_audit to service_role;
