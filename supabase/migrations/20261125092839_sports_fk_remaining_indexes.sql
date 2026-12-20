begin;
create index if not exists sports_hall_of_fame_approved_by_idx on public.sports_hall_of_fame(approved_by);
create index if not exists sports_hall_of_fame_created_by_idx on public.sports_hall_of_fame(created_by);
-- This historical specialist table exists in live Supabase but its exact source migration
-- is not available in the isolated replay chain. Apply the index only where the table exists.
do $$
begin
  if to_regclass('public.sports_specialist_profile_history') is not null then
    create index if not exists sports_specialist_profile_history_changed_by_idx
      on public.sports_specialist_profile_history(changed_by);
  end if;
end
$$;
commit;
