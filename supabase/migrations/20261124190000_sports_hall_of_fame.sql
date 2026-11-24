-- Sports Hall of Fame schema migration.
-- Isolated replay only until a separate explicit approval authorizes live application.
-- Stores public champion profiles and their moderation state.
-- Evidence/document paths remain server-only; public reads go through the allowlisted API.

begin;

create table if not exists public.sports_hall_of_fame (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.sports_tenants(id) on delete restrict,
  athlete_name text not null check (char_length(btrim(athlete_name)) between 2 and 160),
  display_title text not null check (char_length(btrim(display_title)) between 2 and 200),
  discipline_name text not null check (char_length(btrim(discipline_name)) between 2 and 120),
  image_url text,
  biography text check (biography is null or char_length(biography) <= 2000),
  status text not null default 'pending' check (status in ('pending', 'approved')),
  medal_type text check (medal_type is null or medal_type in ('gold', 'silver', 'bronze')),
  achievement_date date not null,
  document_url text,
  consent_status text not null default 'pending' check (consent_status in ('pending', 'approved', 'revoked')),
  minor_subject boolean not null default false,
  guardian_consent_confirmed boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sports_hall_of_fame_approval_consistency
    check ((status = 'pending' and approved_at is null) or (status = 'approved' and approved_at is not null)),
  constraint sports_hall_of_fame_minor_consent_check
    check (not minor_subject or guardian_consent_confirmed),
  constraint sports_hall_of_fame_public_consent_check
    check (status <> 'approved' or (consent_status = 'approved' and (not minor_subject or guardian_consent_confirmed)))
);

create index if not exists sports_hall_of_fame_public_tenant_date_idx
  on public.sports_hall_of_fame (tenant_id, achievement_date desc)
  where status = 'approved';

create index if not exists sports_hall_of_fame_medal_count_idx
  on public.sports_hall_of_fame (tenant_id, medal_type)
  where status = 'approved';

alter table public.sports_hall_of_fame enable row level security;

-- The application uses a server-side service-role client only after resolveTenant()
-- verifies an active owner/admin membership. Do not grant direct browser table access.
revoke all on table public.sports_hall_of_fame from public, anon, authenticated;
grant select, insert, update on table public.sports_hall_of_fame to service_role;

comment on table public.sports_hall_of_fame is
  'Champion profiles for the public Hall of Fame; public access is served only through an approved-only server API.';
comment on column public.sports_hall_of_fame.image_url is
  'Private Storage object path in the existing sports-honors bucket; API returns a short-lived signed image URL.';
comment on column public.sports_hall_of_fame.document_url is
  'Private evidence/document object path; never returned by the public Hall of Fame API.';

commit;
