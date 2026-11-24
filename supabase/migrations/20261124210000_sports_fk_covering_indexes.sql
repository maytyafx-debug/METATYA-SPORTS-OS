-- Cover the eight foreign keys flagged by the live performance advisor.
-- Indexes are additive and preserve all existing records and constraints.
begin;
create index if not exists sports_member_accounts_linked_by_idx on public.sports_member_accounts(linked_by);
create index if not exists sports_member_accounts_member_tenant_idx on public.sports_member_accounts(member_id, tenant_id);
create index if not exists sports_member_history_changed_by_idx on public.sports_member_history(changed_by);
create index if not exists sports_member_history_member_tenant_idx on public.sports_member_history(member_id, tenant_id);
create index if not exists sports_membership_renewal_requested_by_idx on public.sports_membership_renewal_requests(requested_by);
create index if not exists sports_membership_renewal_reviewed_by_idx on public.sports_membership_renewal_requests(reviewed_by);
create index if not exists sports_membership_renewal_member_tenant_idx on public.sports_membership_renewal_requests(member_id, tenant_id);
create index if not exists sports_specialist_profile_history_changed_by_idx on public.sports_specialist_profile_history(changed_by);
commit;
