-- Canonical, cross-sport catalogue foundation.
-- Sport and discipline are classifications, never tenant or product boundaries.
-- Legacy sport_type text columns remain untouched; mapping is a later, evidence-led step.
begin;

create table if not exists public.sports_catalogue (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name_fa text not null check (char_length(trim(name_fa)) between 2 and 120),
  name_en text not null check (char_length(trim(name_en)) between 2 and 120),
  kind text not null check (kind in ('sport', 'discipline')),
  parent_id uuid references public.sports_catalogue(id) on delete restrict,
  status text not null default 'active' check (status in ('active', 'retired')),
  sort_order integer not null default 100 check (sort_order >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((kind = 'sport' and parent_id is null) or (kind = 'discipline' and parent_id is not null))
);

create index if not exists sports_catalogue_active_order_idx
  on public.sports_catalogue(status, sort_order, name_fa);

create table if not exists public.sports_catalogue_aliases (
  id uuid primary key default gen_random_uuid(),
  catalogue_id uuid not null references public.sports_catalogue(id) on delete cascade,
  alias_normalized text not null unique check (char_length(trim(alias_normalized)) between 1 and 160),
  alias_display text not null check (char_length(trim(alias_display)) between 1 and 160),
  created_at timestamptz not null default now()
);

create index if not exists sports_catalogue_aliases_catalogue_idx
  on public.sports_catalogue_aliases(catalogue_id);

alter table public.sports_catalogue enable row level security;
alter table public.sports_catalogue force row level security;
alter table public.sports_catalogue_aliases enable row level security;
alter table public.sports_catalogue_aliases force row level security;

drop policy if exists sports_catalogue_select_active_member on public.sports_catalogue;
create policy sports_catalogue_select_active_member
on public.sports_catalogue for select to authenticated
using (exists (
  select 1
  from public.sports_tenant_memberships m
  join public.sports_tenants t on t.id = m.tenant_id
  where m.user_id = (select auth.uid())
    and m.status = 'active'
    and t.status = 'active'
));

drop policy if exists sports_catalogue_aliases_select_active_member on public.sports_catalogue_aliases;
create policy sports_catalogue_aliases_select_active_member
on public.sports_catalogue_aliases for select to authenticated
using (exists (
  select 1
  from public.sports_tenant_memberships m
  join public.sports_tenants t on t.id = m.tenant_id
  where m.user_id = (select auth.uid())
    and m.status = 'active'
    and t.status = 'active'
));

revoke all on public.sports_catalogue, public.sports_catalogue_aliases from anon, public;
grant select on public.sports_catalogue, public.sports_catalogue_aliases to authenticated;

insert into public.sports_catalogue (code, name_fa, name_en, kind, sort_order)
values
  ('football', 'فوتبال', 'Football', 'sport', 10),
  ('volleyball', 'والیبال', 'Volleyball', 'sport', 20)
on conflict (code) do nothing;

insert into public.sports_catalogue_aliases (catalogue_id, alias_normalized, alias_display)
select c.id, a.alias_normalized, a.alias_display
from public.sports_catalogue c
join (values
  ('football', 'football', 'football'),
  ('football', 'فوتبال', 'فوتبال'),
  ('football', 'soccer', 'soccer'),
  ('volleyball', 'volleyball', 'volleyball'),
  ('volleyball', 'والیبال', 'والیبال')
) as a(code, alias_normalized, alias_display) on a.code = c.code
on conflict (alias_normalized) do nothing;

commit;
