-- Competition registration workflow: tenant-scoped applications with owner/admin review.
alter table public.sports_events
  add column if not exists registration_opens_at timestamptz,
  add column if not exists registration_closes_at timestamptz,
  add column if not exists registration_capacity integer,
  add column if not exists registration_instructions text;

alter table public.sports_events
  add constraint sports_events_registration_capacity_positive
  check (registration_capacity is null or registration_capacity > 0) not valid;

create table if not exists public.sports_competition_registrations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.sports_tenants(id) on delete restrict,
  event_id uuid not null references public.sports_events(id) on delete restrict,
  member_id uuid not null references public.sports_members(id) on delete restrict,
  applicant_note text,
  status text not null default 'pending' check (status in ('pending','approved','rejected','withdrawn')),
  review_note text,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id,event_id,member_id),
  constraint sports_competition_registrations_note_length check (
    applicant_note is null or char_length(applicant_note) <= 2000
  ),
  constraint sports_competition_registrations_review_length check (
    review_note is null or char_length(review_note) <= 2000
  )
);

alter table public.sports_competition_registrations
  add column if not exists document_path text;

create index if not exists sports_competition_registrations_event_status_idx
  on public.sports_competition_registrations(tenant_id,event_id,status,created_at desc);
create index if not exists sports_competition_registrations_member_idx
  on public.sports_competition_registrations(tenant_id,member_id,created_at desc);

create or replace function public.enforce_sports_competition_registration_scope()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.sports_events e
    where e.id = new.event_id and e.tenant_id = new.tenant_id
  ) then
    raise exception 'event does not belong to tenant';
  end if;
  if not exists (
    select 1 from public.sports_members m
    where m.id = new.member_id and m.tenant_id = new.tenant_id
  ) then
    raise exception 'member does not belong to tenant';
  end if;
  if new.document_path is not null and (
    split_part(new.document_path,'/',1) <> new.tenant_id::text or
    split_part(new.document_path,'/',2) <> new.member_id::text or
    split_part(new.document_path,'/',3) <> new.event_id::text or
    split_part(new.document_path,'/',4) = '' or
    split_part(new.document_path,'/',5) <> '' or
    lower(right(new.document_path,4)) <> '.pdf'
  ) then
    raise exception 'competition document path is outside registration scope';
  end if;
  return new;
end;
$$;

drop trigger if exists sports_competition_registration_scope on public.sports_competition_registrations;
create trigger sports_competition_registration_scope
before insert or update of tenant_id,event_id,member_id,document_path on public.sports_competition_registrations
for each row execute function public.enforce_sports_competition_registration_scope();

alter table public.sports_competition_registrations enable row level security;

drop policy if exists sports_events_select_admin_referee on public.sports_events;
create policy sports_events_select_admin_referee on public.sports_events
for select to authenticated using (
  exists (
    select 1 from public.sports_tenant_memberships tm
    where tm.tenant_id = sports_events.tenant_id
      and tm.user_id = (select auth.uid())
      and tm.status = 'active'
      and tm.role in ('owner','admin','referee')
  )
  or (
    is_public = true and status = 'scheduled'
    and exists (
      select 1 from public.sports_member_accounts a
      join public.sports_tenant_memberships tm
        on tm.tenant_id = a.tenant_id and tm.user_id = a.user_id
      where a.tenant_id = sports_events.tenant_id
        and a.user_id = (select auth.uid())
        and tm.status = 'active' and tm.role = 'member'
    )
  )
  or exists (
    select 1 from public.sports_competition_registrations cr
    join public.sports_member_accounts a
      on a.tenant_id = cr.tenant_id and a.member_id = cr.member_id
    join public.sports_tenant_memberships tm
      on tm.tenant_id = a.tenant_id and tm.user_id = a.user_id
    where cr.tenant_id = sports_events.tenant_id
      and cr.event_id = sports_events.id
      and a.user_id = (select auth.uid())
      and tm.status = 'active' and tm.role = 'member'
  )
);

drop policy if exists sports_competition_registrations_select on public.sports_competition_registrations;
create policy sports_competition_registrations_select on public.sports_competition_registrations
for select to authenticated using (
  exists (
    select 1 from public.sports_tenant_memberships tm
    where tm.tenant_id = sports_competition_registrations.tenant_id
      and tm.user_id = (select auth.uid())
      and tm.status = 'active' and tm.role in ('owner','admin')
  )
  or exists (
    select 1 from public.sports_member_accounts a
    join public.sports_tenant_memberships tm
      on tm.tenant_id = a.tenant_id and tm.user_id = a.user_id
    where a.tenant_id = sports_competition_registrations.tenant_id
      and a.member_id = sports_competition_registrations.member_id
      and a.user_id = (select auth.uid())
      and tm.status = 'active' and tm.role = 'member'
  )
);

drop policy if exists sports_competition_registrations_insert_member on public.sports_competition_registrations;
create policy sports_competition_registrations_insert_member on public.sports_competition_registrations
for insert to authenticated with check (
  status = 'pending' and reviewed_by is null and reviewed_at is null
  and exists (
    select 1 from public.sports_member_accounts a
    join public.sports_tenant_memberships tm
      on tm.tenant_id = a.tenant_id and tm.user_id = a.user_id
    where a.tenant_id = sports_competition_registrations.tenant_id
      and a.member_id = sports_competition_registrations.member_id
      and a.user_id = (select auth.uid())
      and tm.status = 'active' and tm.role = 'member'
  )
  and exists (
    select 1 from public.sports_events e
    where e.id = sports_competition_registrations.event_id
      and e.tenant_id = sports_competition_registrations.tenant_id
      and e.is_public = true and e.status = 'scheduled'
      and (e.registration_opens_at is null or e.registration_opens_at <= now())
      and (e.registration_closes_at is null or e.registration_closes_at >= now())
  )
);

drop policy if exists sports_competition_registrations_update_admin on public.sports_competition_registrations;
create policy sports_competition_registrations_update_admin on public.sports_competition_registrations
for update to authenticated using (
  exists (
    select 1 from public.sports_tenant_memberships tm
    where tm.tenant_id = sports_competition_registrations.tenant_id
      and tm.user_id = (select auth.uid())
      and tm.status = 'active' and tm.role in ('owner','admin')
  )
) with check (
  exists (
    select 1 from public.sports_tenant_memberships tm
    where tm.tenant_id = sports_competition_registrations.tenant_id
      and tm.user_id = (select auth.uid())
      and tm.status = 'active' and tm.role in ('owner','admin')
  )
);

grant select, insert, update on public.sports_competition_registrations to authenticated;
grant select on public.sports_events to authenticated;

-- Serialize final approvals per event and enforce capacity at the database boundary.
create or replace function public.enforce_sports_competition_capacity()
returns trigger language plpgsql security invoker set search_path = ''
as $$
declare
  event_capacity integer;
  approved_count integer;
begin
  if new.status = 'approved' and (tg_op = 'INSERT' or old.status is distinct from 'approved') then
    select e.registration_capacity into event_capacity
    from public.sports_events e
    where e.id = new.event_id and e.tenant_id = new.tenant_id
    for update;
    if event_capacity is not null then
      select count(*) into approved_count
      from public.sports_competition_registrations r
      where r.tenant_id = new.tenant_id and r.event_id = new.event_id and r.status = 'approved';
      if approved_count >= event_capacity then
        raise exception 'competition registration capacity reached';
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists sports_competition_registration_capacity on public.sports_competition_registrations;
create trigger sports_competition_registration_capacity
before insert or update of status on public.sports_competition_registrations
for each row execute function public.enforce_sports_competition_capacity();

-- Prevent clients from forging reviewer identity or changing a reviewed decision.
create or replace function public.guard_sports_competition_review()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    if old.status <> 'pending' or new.status not in ('approved','rejected') then
      raise exception 'invalid competition registration state transition';
    end if;
    if new.reviewed_by is distinct from (select auth.uid()) or new.reviewed_at is null then
      raise exception 'reviewer identity is invalid';
    end if;
  elsif tg_op = 'UPDATE' and (
    new.reviewed_by is distinct from old.reviewed_by or
    new.reviewed_at is distinct from old.reviewed_at
  ) then
    raise exception 'review metadata cannot be changed independently';
  end if;
  return new;
end;
$$;

drop trigger if exists sports_competition_registration_review_guard on public.sports_competition_registrations;
create trigger sports_competition_registration_review_guard
before update on public.sports_competition_registrations
for each row execute function public.guard_sports_competition_review();

-- Private PDF evidence for competition applications.
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('sports-competition-documents','sports-competition-documents',false,10485760,array['application/pdf'])
on conflict (id) do update set
  public=false,
  file_size_limit=10485760,
  allowed_mime_types=array['application/pdf'];

drop policy if exists sports_competition_documents_insert_member on storage.objects;
create policy sports_competition_documents_insert_member on storage.objects
for insert to authenticated with check (
  bucket_id='sports-competition-documents'
  and (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
  and (storage.foldername(name))[2] ~* '^[0-9a-f-]{36}$'
  and (storage.foldername(name))[3] ~* '^[0-9a-f-]{36}$'
  and exists (
    select 1 from public.sports_member_accounts a
    join public.sports_tenant_memberships tm
      on tm.tenant_id=a.tenant_id and tm.user_id=a.user_id
    where a.tenant_id=(storage.foldername(name))[1]::uuid
      and a.member_id=(storage.foldername(name))[2]::uuid
      and a.user_id=(select auth.uid())
      and tm.status='active' and tm.role='member'
  )
  and exists (
    select 1 from public.sports_events e
    where e.id=(storage.foldername(name))[3]::uuid
      and e.tenant_id=(storage.foldername(name))[1]::uuid
      and e.is_public=true and e.status='scheduled'
  )
);

drop policy if exists sports_competition_documents_select on storage.objects;
create policy sports_competition_documents_select on storage.objects
for select to authenticated using (
  bucket_id='sports-competition-documents'
  and (
    exists (
      select 1 from public.sports_tenant_memberships tm
      where tm.tenant_id=(storage.foldername(name))[1]::uuid
        and tm.user_id=(select auth.uid())
        and tm.status='active' and tm.role in ('owner','admin')
    )
    or exists (
      select 1 from public.sports_member_accounts a
      join public.sports_tenant_memberships tm
        on tm.tenant_id=a.tenant_id and tm.user_id=a.user_id
      where a.tenant_id=(storage.foldername(name))[1]::uuid
        and a.member_id=(storage.foldername(name))[2]::uuid
        and a.user_id=(select auth.uid())
        and tm.status='active' and tm.role='member'
    )
  )
);

drop policy if exists sports_competition_documents_delete_unlinked on storage.objects;
create policy sports_competition_documents_delete_unlinked on storage.objects
for delete to authenticated using (
  bucket_id='sports-competition-documents'
  and (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
  and (storage.foldername(name))[2] ~* '^[0-9a-f-]{36}$'
  and exists (
    select 1 from public.sports_member_accounts a
    join public.sports_tenant_memberships tm
      on tm.tenant_id=a.tenant_id and tm.user_id=a.user_id
    where a.tenant_id=(storage.foldername(name))[1]::uuid
      and a.member_id=(storage.foldername(name))[2]::uuid
      and a.user_id=(select auth.uid())
      and tm.status='active' and tm.role='member'
  )
  and not exists (
    select 1 from public.sports_competition_registrations cr
    where cr.document_path=name
  )
);
) then
    raise exception 'competition document path is outside registration scope';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists sports_competition_registration_scope on public.sports_competition_registrations;
create trigger sports_competition_registration_scope
before insert or update of tenant_id,event_id,member_id on public.sports_competition_registrations
for each row execute function public.enforce_sports_competition_registration_scope();

alter table public.sports_competition_registrations enable row level security;

drop policy if exists sports_events_select_admin_referee on public.sports_events;
create policy sports_events_select_admin_referee on public.sports_events
for select to authenticated using (
  exists (
    select 1 from public.sports_tenant_memberships tm
    where tm.tenant_id = sports_events.tenant_id
      and tm.user_id = (select auth.uid())
      and tm.status = 'active'
      and tm.role in ('owner','admin','referee')
  )
  or (
    is_public = true and status = 'scheduled'
    and exists (
      select 1 from public.sports_member_accounts a
      join public.sports_tenant_memberships tm
        on tm.tenant_id = a.tenant_id and tm.user_id = a.user_id
      where a.tenant_id = sports_events.tenant_id
        and a.user_id = (select auth.uid())
        and tm.status = 'active' and tm.role = 'member'
    )
  )
  or exists (
    select 1 from public.sports_competition_registrations cr
    join public.sports_member_accounts a
      on a.tenant_id = cr.tenant_id and a.member_id = cr.member_id
    join public.sports_tenant_memberships tm
      on tm.tenant_id = a.tenant_id and tm.user_id = a.user_id
    where cr.tenant_id = sports_events.tenant_id
      and cr.event_id = sports_events.id
      and a.user_id = (select auth.uid())
      and tm.status = 'active' and tm.role = 'member'
  )
);

drop policy if exists sports_competition_registrations_select on public.sports_competition_registrations;
create policy sports_competition_registrations_select on public.sports_competition_registrations
for select to authenticated using (
  exists (
    select 1 from public.sports_tenant_memberships tm
    where tm.tenant_id = sports_competition_registrations.tenant_id
      and tm.user_id = (select auth.uid())
      and tm.status = 'active' and tm.role in ('owner','admin')
  )
  or exists (
    select 1 from public.sports_member_accounts a
    join public.sports_tenant_memberships tm
      on tm.tenant_id = a.tenant_id and tm.user_id = a.user_id
    where a.tenant_id = sports_competition_registrations.tenant_id
      and a.member_id = sports_competition_registrations.member_id
      and a.user_id = (select auth.uid())
      and tm.status = 'active' and tm.role = 'member'
  )
);

drop policy if exists sports_competition_registrations_insert_member on public.sports_competition_registrations;
create policy sports_competition_registrations_insert_member on public.sports_competition_registrations
for insert to authenticated with check (
  status = 'pending' and reviewed_by is null and reviewed_at is null
  and exists (
    select 1 from public.sports_member_accounts a
    join public.sports_tenant_memberships tm
      on tm.tenant_id = a.tenant_id and tm.user_id = a.user_id
    where a.tenant_id = sports_competition_registrations.tenant_id
      and a.member_id = sports_competition_registrations.member_id
      and a.user_id = (select auth.uid())
      and tm.status = 'active' and tm.role = 'member'
  )
  and exists (
    select 1 from public.sports_events e
    where e.id = sports_competition_registrations.event_id
      and e.tenant_id = sports_competition_registrations.tenant_id
      and e.is_public = true and e.status = 'scheduled'
      and (e.registration_opens_at is null or e.registration_opens_at <= now())
      and (e.registration_closes_at is null or e.registration_closes_at >= now())
  )
);

drop policy if exists sports_competition_registrations_update_admin on public.sports_competition_registrations;
create policy sports_competition_registrations_update_admin on public.sports_competition_registrations
for update to authenticated using (
  exists (
    select 1 from public.sports_tenant_memberships tm
    where tm.tenant_id = sports_competition_registrations.tenant_id
      and tm.user_id = (select auth.uid())
      and tm.status = 'active' and tm.role in ('owner','admin')
  )
) with check (
  exists (
    select 1 from public.sports_tenant_memberships tm
    where tm.tenant_id = sports_competition_registrations.tenant_id
      and tm.user_id = (select auth.uid())
      and tm.status = 'active' and tm.role in ('owner','admin')
  )
);

grant select, insert, update on public.sports_competition_registrations to authenticated;
grant select on public.sports_events to authenticated;

-- Serialize final approvals per event and enforce capacity at the database boundary.
create or replace function public.enforce_sports_competition_capacity()
returns trigger language plpgsql security invoker set search_path = ''
as $$
declare
  event_capacity integer;
  approved_count integer;
begin
  if new.status = 'approved' and (tg_op = 'INSERT' or old.status is distinct from 'approved') then
    select e.registration_capacity into event_capacity
    from public.sports_events e
    where e.id = new.event_id and e.tenant_id = new.tenant_id
    for update;
    if event_capacity is not null then
      select count(*) into approved_count
      from public.sports_competition_registrations r
      where r.tenant_id = new.tenant_id and r.event_id = new.event_id and r.status = 'approved';
      if approved_count >= event_capacity then
        raise exception 'competition registration capacity reached';
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists sports_competition_registration_capacity on public.sports_competition_registrations;
create trigger sports_competition_registration_capacity
before insert or update of status on public.sports_competition_registrations
for each row execute function public.enforce_sports_competition_capacity();

-- Prevent clients from forging reviewer identity or changing a reviewed decision.
create or replace function public.guard_sports_competition_review()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    if old.status <> 'pending' or new.status not in ('approved','rejected') then
      raise exception 'invalid competition registration state transition';
    end if;
    if new.reviewed_by is distinct from (select auth.uid()) or new.reviewed_at is null then
      raise exception 'reviewer identity is invalid';
    end if;
  elsif tg_op = 'UPDATE' and (
    new.reviewed_by is distinct from old.reviewed_by or
    new.reviewed_at is distinct from old.reviewed_at
  ) then
    raise exception 'review metadata cannot be changed independently';
  end if;
  return new;
end;
$$;

drop trigger if exists sports_competition_registration_review_guard on public.sports_competition_registrations;
create trigger sports_competition_registration_review_guard
before update on public.sports_competition_registrations
for each row execute function public.guard_sports_competition_review();

-- Private PDF evidence for competition applications.
alter table public.sports_competition_registrations
  add column if not exists document_path text;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('sports-competition-documents','sports-competition-documents',false,10485760,array['application/pdf'])
on conflict (id) do update set
  public=false,
  file_size_limit=10485760,
  allowed_mime_types=array['application/pdf'];

drop policy if exists sports_competition_documents_insert_member on storage.objects;
create policy sports_competition_documents_insert_member on storage.objects
for insert to authenticated with check (
  bucket_id='sports-competition-documents'
  and (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
  and (storage.foldername(name))[2] ~* '^[0-9a-f-]{36}$'
  and (storage.foldername(name))[3] ~* '^[0-9a-f-]{36}$'
  and exists (
    select 1 from public.sports_member_accounts a
    join public.sports_tenant_memberships tm
      on tm.tenant_id=a.tenant_id and tm.user_id=a.user_id
    where a.tenant_id=(storage.foldername(name))[1]::uuid
      and a.member_id=(storage.foldername(name))[2]::uuid
      and a.user_id=(select auth.uid())
      and tm.status='active' and tm.role='member'
  )
  and exists (
    select 1 from public.sports_events e
    where e.id=(storage.foldername(name))[3]::uuid
      and e.tenant_id=(storage.foldername(name))[1]::uuid
      and e.is_public=true and e.status='scheduled'
  )
);

drop policy if exists sports_competition_documents_select on storage.objects;
create policy sports_competition_documents_select on storage.objects
for select to authenticated using (
  bucket_id='sports-competition-documents'
  and (
    exists (
      select 1 from public.sports_tenant_memberships tm
      where tm.tenant_id=(storage.foldername(name))[1]::uuid
        and tm.user_id=(select auth.uid())
        and tm.status='active' and tm.role in ('owner','admin')
    )
    or exists (
      select 1 from public.sports_member_accounts a
      join public.sports_tenant_memberships tm
        on tm.tenant_id=a.tenant_id and tm.user_id=a.user_id
      where a.tenant_id=(storage.foldername(name))[1]::uuid
        and a.member_id=(storage.foldername(name))[2]::uuid
        and a.user_id=(select auth.uid())
        and tm.status='active' and tm.role='member'
    )
  )
);

drop policy if exists sports_competition_documents_delete_unlinked on storage.objects;
create policy sports_competition_documents_delete_unlinked on storage.objects
for delete to authenticated using (
  bucket_id='sports-competition-documents'
  and (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
  and (storage.foldername(name))[2] ~* '^[0-9a-f-]{36}$'
  and exists (
    select 1 from public.sports_member_accounts a
    join public.sports_tenant_memberships tm
      on tm.tenant_id=a.tenant_id and tm.user_id=a.user_id
    where a.tenant_id=(storage.foldername(name))[1]::uuid
      and a.member_id=(storage.foldername(name))[2]::uuid
      and a.user_id=(select auth.uid())
      and tm.status='active' and tm.role='member'
  )
  and not exists (
    select 1 from public.sports_competition_registrations cr
    where cr.document_path=name
  )
);
