-- Add shooting as a canonical sport without rewriting the original catalogue migration.
-- Safe to apply more than once; this does not alter tenant or athlete records.
begin;

insert into public.sports_catalogue (code, name_fa, name_en, kind, sort_order)
values ('shooting', 'تیراندازی', 'Shooting', 'sport', 30)
on conflict (code) do nothing;

insert into public.sports_catalogue_aliases (catalogue_id, alias_normalized, alias_display)
select c.id, a.alias_normalized, a.alias_display
from public.sports_catalogue c
join (values
  ('shooting', 'shooting'),
  ('تیراندازی', 'تیراندازی'),
  ('target shooting', 'target shooting'),
  ('sport shooting', 'sport shooting')
) as a(alias_normalized, alias_display) on true
where c.code = 'shooting'
on conflict (alias_normalized) do nothing;

commit;
