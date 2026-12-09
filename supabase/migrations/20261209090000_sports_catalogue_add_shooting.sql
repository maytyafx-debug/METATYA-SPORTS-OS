-- Add the shooting sport to the shared canonical catalogue.
-- Additive only: preserves existing catalogue rows and legacy sport_type values.
begin;

insert into public.sports_catalogue (code, name_fa, name_en, kind, sort_order)
values ('shooting', 'تیراندازی', 'Shooting', 'sport', 30)
on conflict (code) do nothing;

insert into public.sports_catalogue_aliases (catalogue_id, alias_normalized, alias_display)
select c.id, a.alias_normalized, a.alias_display
from public.sports_catalogue c
join (values
  ('shooting', 'shooting', 'shooting'),
  ('shooting', 'تیراندازی', 'تیراندازی'),
  ('shooting', 'target shooting', 'target shooting')
) as a(code, alias_normalized, alias_display) on a.code = c.code
on conflict (alias_normalized) do nothing;

commit;
