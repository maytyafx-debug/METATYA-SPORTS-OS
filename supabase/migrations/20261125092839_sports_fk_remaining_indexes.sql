begin;
create index if not exists sports_hall_of_fame_approved_by_idx on public.sports_hall_of_fame(approved_by);
create index if not exists sports_hall_of_fame_created_by_idx on public.sports_hall_of_fame(created_by);
create index if not exists sports_specialist_profile_history_changed_by_idx on public.sports_specialist_profile_history(changed_by);
commit;