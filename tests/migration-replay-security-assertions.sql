\set ON_ERROR_STOP on
do $$
declare v_phone text; v_birth date; n integer; v_force boolean;
begin
 if not has_column_privilege('authenticated','public.sports_members','tenant_id','INSERT')
 or not has_column_privilege('authenticated','public.sports_members','full_name','INSERT')
 or not has_column_privilege('authenticated','public.sports_members','sport_type','INSERT')
 or has_column_privilege('authenticated','public.sports_members','status','INSERT')
 then raise exception 'minimal member creation grants missing or status insert remains'; end if;
 if has_column_privilege('authenticated','public.sports_members','phone','INSERT')
 or has_column_privilege('authenticated','public.sports_members','birth_date','INSERT')
 then raise exception 'sensitive member creation column grant remains'; end if;
 if has_column_privilege('authenticated','public.sports_members','phone','SELECT')
 or has_column_privilege('authenticated','public.sports_members','birth_date','SELECT')
 or has_column_privilege('anon','public.sports_members','phone','SELECT')
 or has_column_privilege('anon','public.sports_members','birth_date','SELECT')
 or has_column_privilege('authenticated','public.sports_members','phone','INSERT')
 or has_column_privilege('authenticated','public.sports_members','birth_date','UPDATE')
 then raise exception 'sensitive source-column grant remains'; end if;
 if has_table_privilege('authenticated','public.sports_member_history','INSERT')
 or has_table_privilege('authenticated','public.sports_member_history','UPDATE')
 or has_table_privilege('authenticated','public.sports_member_history','DELETE')
 or has_table_privilege('anon','public.sports_member_history','SELECT')
 or has_table_privilege('service_role','public.sports_member_history','INSERT')
 or has_table_privilege('service_role','public.sports_member_history','UPDATE')
 or has_table_privilege('service_role','public.sports_member_history','DELETE')
 or not has_table_privilege('service_role','public.sports_member_history','SELECT')
 then raise exception 'member history grants are not least privilege'; end if;
 if has_table_privilege('authenticated','public.sports_members','DELETE') then raise exception 'authenticated can hard-delete members'; end if;
 if has_column_privilege('authenticated','public.sports_members','status','INSERT')
 or has_column_privilege('authenticated','public.sports_members','status','UPDATE') then
   raise exception 'authenticated can directly set membership status'; end if;
 if not has_function_privilege('authenticated','public.set_sports_member_status(uuid,uuid,text,text)','EXECUTE')
 or has_function_privilege('anon','public.set_sports_member_status(uuid,uuid,text,text)','EXECUTE') then
   raise exception 'controlled member status RPC grants are incorrect'; end if;
 select relforcerowsecurity into v_force from pg_class where oid='public.sports_member_history'::regclass;
 if not coalesce(v_force,false) then raise exception 'member history FORCE RLS missing'; end if;
 select phone,birth_date into v_phone,v_birth from public.sports_member_private where member_id='10000000-0000-4000-8000-000000000030';
 if v_phone <> '+10000000001' or v_birth <> date '2000-01-01' then raise exception 'private data copy failed'; end if;
 if not has_function_privilege('authenticated','private.has_active_tenant_role(uuid,text[])','EXECUTE')
 or has_function_privilege('anon','private.has_active_tenant_role(uuid,text[])','EXECUTE')
 then raise exception 'tenant role helper grants incorrect'; end if;
end $$;

set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000010',false);
do $$ declare n integer;
begin
 select count(*) into n from public.sports_members where tenant_id='10000000-0000-4000-8000-000000000001';
 -- The isolated coach integration fixture adds one synthetic coach member to this tenant.
 if n<>2 then
   raise exception 'tenant owner cannot read own directory: visible %, uid %, helper %, membership %, tenant %',
     n, auth.uid(),
     private.has_active_tenant_role('10000000-0000-4000-8000-000000000001', array['owner','admin','referee','coach','staff']::text[]),
     (select count(*) from public.sports_tenant_memberships where tenant_id='10000000-0000-4000-8000-000000000001' and user_id=auth.uid() and status='active' and role='owner'),
     (select status from public.sports_tenants where id='10000000-0000-4000-8000-000000000001');
 end if;
 select count(*) into n from public.sports_members where tenant_id='10000000-0000-4000-8000-000000000002';
 if n<>0 then raise exception 'cross-tenant rows leaked'; end if;
 select count(*) into n from public.sports_member_private where member_id='10000000-0000-4000-8000-000000000030';
 if n<>1 then raise exception 'owner cannot read private data'; end if;
 begin perform phone from public.sports_members where id='10000000-0000-4000-8000-000000000030';
 raise exception 'phone should not be selectable'; exception when insufficient_privilege then null; end;
 begin insert into public.sports_member_history(tenant_id,member_id,change_type)
 values('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000030','update');
 raise exception 'direct audit insert should be denied'; exception when insufficient_privilege then null; end;
 begin delete from public.sports_members where id='10000000-0000-4000-8000-000000000030';
 raise exception 'hard member delete should be denied'; exception when insufficient_privilege then null; end;
 begin insert into public.sports_members(tenant_id,full_name,sport_type)
 values('10000000-0000-4000-8000-000000000002','Cross Tenant Insert','volleyball');
 raise exception 'cross-tenant insert should be denied'; exception when insufficient_privilege then null; end;
 begin update public.sports_members set tenant_id='10000000-0000-4000-8000-000000000002'
 where id='10000000-0000-4000-8000-000000000030';
 raise exception 'tenant reassignment should be denied'; exception when insufficient_privilege then null; end;
end $$;
update public.sports_member_private set birth_date=date '2000-01-02'
 where member_id='10000000-0000-4000-8000-000000000030';
reset role;

do $$ declare n integer; payload jsonb;
begin
 select count(*) into n from public.sports_member_history
 where member_id='10000000-0000-4000-8000-000000000030'
 and new_data->>'private_fields_updated'='true';
 if n<>1 then raise exception 'private-data history event missing'; end if;
 select new_data into payload from public.sports_member_history
 where member_id='10000000-0000-4000-8000-000000000030'
 and new_data->>'private_fields_updated'='true';
 if payload ? 'phone' or payload ? 'birth_date' then raise exception 'private data leaked into audit history'; end if;
end $$;

set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000011',false);
do $$ declare n integer;
begin
 select count(*) into n from public.sports_member_private where member_id='10000000-0000-4000-8000-000000000030';
 if n<>0 then raise exception 'coach can read private data'; end if;
 begin insert into public.sports_members(tenant_id,full_name,sport_type)
 values('10000000-0000-4000-8000-000000000001','Coach Forbidden','volleyball');
 raise exception 'coach should not create members'; exception when insufficient_privilege then null; end;
end $$;
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000010',false);
insert into public.sports_members(tenant_id,full_name,sport_type,membership_number,category)
values('10000000-0000-4000-8000-000000000001','Synthetic New Athlete','volleyball','SYN-003','adult');
reset role;

do $$ declare v_id uuid; n integer; payload jsonb;
begin
 select id into v_id from public.sports_members where full_name='Synthetic New Athlete';
 select count(*) into n from public.sports_member_history where member_id=v_id;
 if n<>1 then raise exception 'member creation history missing'; end if;
 select new_data into payload from public.sports_member_history where member_id=v_id;
 if payload ? 'phone' or payload ? 'birth_date' then raise exception 'sensitive data leaked into history'; end if;
end $$;

set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000010',false);
do $member_status_test$ declare v_id uuid;
begin
 select id into v_id from public.sports_members where full_name='Synthetic New Athlete';
 begin
   update public.sports_members set status='inactive' where id=v_id;
   raise exception 'direct status update should be denied';
 exception when insufficient_privilege then null; end;
 perform public.set_sports_member_status(v_id,'10000000-0000-4000-8000-000000000001','suspended','synthetic suspension check');
 perform public.set_sports_member_status(v_id,'10000000-0000-4000-8000-000000000001','inactive','synthetic deactivation check');
end $member_status_test$;
do $member_status_audit$ declare n integer; v_id uuid;
begin
 select id into v_id from public.sports_members where full_name='Synthetic New Athlete';
 select count(*) into n from public.sports_member_identity_decisions
 where member_id=v_id and from_member_status='inactive' and to_member_status='suspended';
 if n<>1 then raise exception 'suspension audit decision missing'; end if;
 select count(*) into n from public.sports_member_identity_decisions
 where member_id=v_id and from_member_status='suspended' and to_member_status='inactive';
 if n<>1 then raise exception 'deactivation audit decision missing'; end if;
 begin
   perform public.review_sports_member_identity(v_id,'10000000-0000-4000-8000-000000000001','pending','activation must require verified state',true);
   raise exception 'activation without verified identity should be denied';
 exception when check_violation or invalid_parameter_value then null; end;
 begin
   perform public.review_sports_member_identity(v_id,'10000000-0000-4000-8000-000000000001','verified','must require approved identity document',true);
   raise exception 'activation without approved identity document should be denied';
 exception when invalid_parameter_value then null; end;
 insert into public.sports_member_identity_documents
   (id,tenant_id,member_id,uploaded_by,document_type,storage_path,mime_type,file_size,original_file_name)
 values
   ('10000000-0000-4000-8000-000000000040','10000000-0000-4000-8000-000000000001',v_id,
    auth.uid(),'national_id',
    '10000000-0000-4000-8000-000000000001/'||v_id::text||'/10000000-0000-4000-8000-000000000040.pdf',
    'application/pdf',123,'synthetic-identity.pdf');
 perform public.review_sports_member_identity_document(
   '10000000-0000-4000-8000-000000000040','10000000-0000-4000-8000-000000000001','approved','synthetic identity document approved'
 );
 perform public.review_sports_member_identity(v_id,'10000000-0000-4000-8000-000000000001','verified','synthetic identity verified',true);
 select count(*) into n from public.sports_members where id=v_id and status='active';
 if n<>1 then raise exception 'verified identity did not activate member'; end if;
 select count(*) into n from public.sports_member_identity_decisions
 where member_id=v_id and from_member_status='inactive' and to_member_status='active' and activated=true;
 if n<>1 then raise exception 'activation audit decision missing'; end if;
 begin update public.sports_member_history set change_type='update';
 raise exception 'history update should be denied'; exception when insufficient_privilege then null; end;
end $member_status_audit$;
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000020',false);
do $$ begin
 begin update public.sports_tenant_memberships set status='left'
 where tenant_id='10000000-0000-4000-8000-000000000002' and user_id='10000000-0000-4000-8000-000000000020';
 raise exception 'last active owner removal should be denied'; exception when check_violation then null; end;
end $$;
reset role;
\echo 'Sports security and migration replay assertions passed.'


do $$
declare v_public boolean; v_limit bigint; v_policies integer;
begin
 select public,file_size_limit into v_public,v_limit
 from storage.buckets where id='sports-honors';
 if coalesce(v_public,true) or v_limit<>8388608 then
   raise exception 'sports honors media bucket configuration is incorrect';
 end if;
 select count(*) into v_policies from pg_policies
 where schemaname='storage' and tablename='objects'
   and policyname in ('sports_honors_media_manager_select','sports_honors_media_public_select','sports_honors_media_manager_insert','sports_honors_media_manager_delete');
 if v_policies<>4 then raise exception 'sports honors storage access policies missing'; end if;
 if not has_function_privilege('anon','private.can_read_public_sports_honor_image(text)','EXECUTE') then
   raise exception 'published image access guard is not executable by anon';
 end if;
 if not has_function_privilege('anon','public.get_public_sports_honors(text)','EXECUTE') then
   raise exception 'public honors feed function is not executable by anon';
 end if;
end $$;
\echo 'Sports honors storage and publication assertions passed.'


insert into public.sports_honors(
 tenant_id,honor_type,title,achievement_year,image_path,is_public
) values
(
 '10000000-0000-4000-8000-000000000001','cup','Synthetic Published Trophy',2026,
 '10000000-0000-4000-8000-000000000001/published-cup.jpg',true
),
(
 '10000000-0000-4000-8000-000000000001','medal','Synthetic Draft Medal',2025,
 '10000000-0000-4000-8000-000000000001/draft-medal.jpg',false
);

set role anon;
do $$
declare n integer;
begin
 select count(*) into n from public.get_public_sports_honors('synthetic-tenant-one')
 where title like 'Synthetic %';
 if n<>1 then raise exception 'public honors feed exposed draft or omitted published honor'; end if;
 if not private.can_read_public_sports_honor_image('10000000-0000-4000-8000-000000000001/published-cup.jpg') then
   raise exception 'published honors image should be signable';
 end if;
 if private.can_read_public_sports_honor_image('10000000-0000-4000-8000-000000000001/draft-medal.jpg') then
   raise exception 'draft honors image must remain private';
 end if;
end $$;
reset role;
\echo 'Published honors privacy and signed-media assertions passed.'


-- Public inquiry review: approval creates one inactive member file, records an audit
-- decision, and is idempotent. Applicant identity is not linked to an auth account here.
INSERT INTO public.sports_public_inquiries (
  id, tenant_id, applicant_name, sport_type, city, contact_phone,
  is_minor, guardian_name, guardian_phone, guardian_consent,
  contact_consent, phone_fingerprint, status
) VALUES (
  '20000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000001',
  'Synthetic Inquiry Approval', 'volleyball', 'Ilam', '+10000000021',
  false, NULL, NULL, false, true, 'replay-inquiry-approval-001', 'pending'
), (
  '20000000-0000-4000-8000-000000000002',
  '10000000-0000-4000-8000-000000000001',
  'Synthetic Inquiry More Info', 'football', 'Ilam', '+10000000022',
  false, NULL, NULL, false, true, 'replay-inquiry-needs-info-002', 'pending'
), (
  '20000000-0000-4000-8000-000000000003',
  '10000000-0000-4000-8000-000000000002',
  'Synthetic Cross Tenant Inquiry', 'volleyball', 'Ilam', '+10000000023',
  false, NULL, NULL, false, true, 'replay-inquiry-cross-tenant-003', 'pending'
);

set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000010',false);
do $$
declare first_result jsonb; second_result jsonb; v_member uuid; n integer;
begin
  first_result := public.review_sports_public_inquiry(
    '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'approved', 'Synthetic approval note'
  );
  second_result := public.review_sports_public_inquiry(
    '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'approved', 'Synthetic approval note'
  );
  v_member := (first_result->>'member_id')::uuid;
  if v_member is null or (second_result->>'member_id')::uuid <> v_member
     or coalesce((second_result->>'idempotent')::boolean,false) is not true then
    raise exception 'approval retry was not idempotent';
  end if;
  select count(*) into n from public.sports_members
    where id=v_member and tenant_id='10000000-0000-4000-8000-000000000001'
      and full_name='Synthetic Inquiry Approval' and status='inactive';
  if n<>1 then raise exception 'approved inquiry did not create exactly one inactive member file'; end if;
  select count(*) into n from public.sports_public_inquiry_decisions
    where inquiry_id='20000000-0000-4000-8000-000000000001';
  if n<>1 then raise exception 'approval decision audit missing or duplicated'; end if;

  perform public.review_sports_public_inquiry(
    '20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'needs_info', 'Please complete the application'
  );
  select count(*) into n from public.sports_public_inquiries
    where id='20000000-0000-4000-8000-000000000002'
      and status='needs_info' and review_note='Please complete the application'
      and created_member_id is null;
  if n<>1 then raise exception 'needs-info workflow failed'; end if;

  begin
    perform public.review_sports_public_inquiry(
      '20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', 'approved', NULL
    );
    raise exception 'cross-tenant inquiry review should be denied';
  exception when no_data_found then
    null;
  end;
end $$;
reset role;

do $$
declare n integer;
begin
  select count(*) into n from public.sports_public_inquiry_decisions
    where inquiry_id='20000000-0000-4000-8000-000000000001'
      and actor_id='10000000-0000-4000-8000-000000000010'
      and to_status='approved';
  if n<>1 then raise exception 'approved decision audit actor or status incorrect'; end if;
  if has_table_privilege('authenticated','public.sports_public_inquiry_decisions','UPDATE')
     or has_table_privilege('authenticated','public.sports_public_inquiry_decisions','DELETE')
     or has_table_privilege('anon','public.sports_public_inquiry_decisions','SELECT') then
    raise exception 'inquiry decision audit privileges are too broad';
  end if;
  if has_function_privilege('anon','public.review_sports_public_inquiry(uuid,uuid,text,text)','EXECUTE')
     or has_function_privilege('authenticated','public.review_sports_public_inquiry(uuid,text,text)','EXECUTE') then
    raise exception 'anonymous inquiry review execution must be denied';
  end if;
end $$;
\echo 'Public inquiry approval, audit, tenant isolation and idempotency assertions passed.'


-- Public honors must be hidden through both direct table RLS and signed-media checks
-- whenever the owning tenant is suspended.
INSERT INTO public.sports_honors(
 id,tenant_id,honor_type,title,achievement_year,image_path,is_public
) VALUES (
 '20000000-0000-4000-8000-000000000004','10000000-0000-4000-8000-000000000002','medal','Synthetic Suspended Tenant Honor',2026,
 '10000000-0000-4000-8000-000000000002/suspended-honor.jpg',true
);
UPDATE public.sports_tenants
SET status='suspended'
WHERE id='10000000-0000-4000-8000-000000000002';

set role anon;
do $$
declare v_id uuid; n integer;
begin
 begin
   select id into v_id from public.sports_honors
   where id = '20000000-0000-4000-8000-000000000004'::uuid;
   if v_id is not null then raise exception 'direct honors RLS exposed suspended tenant content'; end if;
 exception when insufficient_privilege then
   -- Direct table access is intentionally unavailable to anon in this schema;
   -- public reads are exposed through the guarded SECURITY DEFINER function.
   v_id := null;
 end;
 if private.can_read_public_sports_honor_image(
   '10000000-0000-4000-8000-000000000002/suspended-honor.jpg'
 ) then raise exception 'signed-media guard exposed suspended tenant content'; end if;
 if private.can_read_public_sports_honor(
   '20000000-0000-4000-8000-000000000004'::uuid
 ) then raise exception 'public honor visibility helper accepted suspended tenant'; end if;
end $$;
reset role;

UPDATE public.sports_tenants
SET status='active'
WHERE id='10000000-0000-4000-8000-000000000002';
\echo 'Inactive-tenant honors and media privacy assertions passed.'

-- Federation directory: official website URLs stay NULL until verified; access is authenticated.
INSERT INTO public.sports_federation_directory(id,name,organization_type,website_url,verification_status)
VALUES('30000000-0000-4000-8000-000000000001','Synthetic Federation Directory Entry','international_federation',NULL,'unverified');
DO $$
BEGIN
 IF has_table_privilege('anon','public.sports_federation_directory','SELECT')
    OR has_table_privilege('anon','public.sports_federation_directory','INSERT') THEN
  RAISE EXCEPTION 'anonymous federation directory access must be denied';
 END IF;
 IF has_table_privilege('authenticated','public.sports_facility_booking_audit','INSERT')
    OR has_table_privilege('authenticated','public.sports_facility_booking_audit','UPDATE')
    OR has_table_privilege('authenticated','public.sports_facility_booking_audit','DELETE') THEN
  RAISE EXCEPTION 'booking audit must be append-only';
 END IF;
END $$;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000010',false);
DO $$
DECLARE n integer;
BEGIN
 SELECT count(*) INTO n FROM public.sports_federation_directory
 WHERE id='30000000-0000-4000-8000-000000000001' AND website_url IS NULL;
 IF n<>1 THEN RAISE EXCEPTION 'directory URL must remain NULL when no verified URL supplied'; END IF;
 INSERT INTO public.sports_federation_directory(name,organization_type,website_url)
 VALUES('Synthetic Owner Managed Entry','official_resource',NULL);
END $$;
INSERT INTO public.sports_facilities(id,tenant_id,name,facility_type,created_by)
VALUES('30000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','Synthetic Audit Facility','sports_hall','10000000-0000-4000-8000-000000000010');
INSERT INTO public.sports_facility_bookings(id,tenant_id,facility_id,requested_by,title,starts_at,ends_at,status)
VALUES('30000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000010','Synthetic Audit Booking','2099-01-01T10:00:00Z','2099-01-01T11:00:00Z','pending');
UPDATE public.sports_facility_bookings SET status='approved' WHERE id='30000000-0000-4000-8000-000000000003';
DO $$
DECLARE n integer;
BEGIN
 SELECT count(*) INTO n FROM public.sports_facility_booking_audit WHERE booking_id='30000000-0000-4000-8000-000000000003';
 IF n<>2 THEN RAISE EXCEPTION 'booking creation and approval audit rows missing'; END IF;
END $$;
RESET ROLE;
\echo 'Federation directory, empty official URLs and append-only booking audit assertions passed.'


-- Athlete self-service RLS: a member account sees exactly its linked profile and
-- result rows, while another member's records in the same tenant remain invisible.
INSERT INTO auth.users(id) VALUES ('10000000-0000-4000-8000-000000000013');
INSERT INTO public.sports_tenant_memberships(tenant_id,user_id,role,status)
VALUES ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000013','member','active');
INSERT INTO public.sports_members(id,tenant_id,full_name,sport_type,status,membership_number,category)
VALUES
 ('10000000-0000-4000-8000-000000000033','10000000-0000-4000-8000-000000000001','Synthetic Linked Athlete','volleyball','active','SYN-003','adult');
INSERT INTO public.sports_member_accounts(tenant_id,member_id,user_id,linked_by)
VALUES ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000033','10000000-0000-4000-8000-000000000013','10000000-0000-4000-8000-000000000010');
INSERT INTO public.sports_events(id,tenant_id,title,sport_type,event_date,status)
VALUES ('10000000-0000-4000-8000-000000000040','10000000-0000-4000-8000-000000000001','Synthetic Athlete Event','volleyball','2026-11-20T10:00:00Z','completed');
INSERT INTO public.sports_results(id,tenant_id,member_id,event_id,score,rank)
VALUES
 ('10000000-0000-4000-8000-000000000050','10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000033','10000000-0000-4000-8000-000000000040',9.5,1),
 ('10000000-0000-4000-8000-000000000051','10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000030','10000000-0000-4000-8000-000000000040',8.5,2);

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000013',false);
DO $$
DECLARE member_count integer; result_count integer; wrong_member_count integer; wrong_result_count integer;
BEGIN
 SELECT count(*) INTO member_count FROM public.sports_members
 WHERE tenant_id='10000000-0000-4000-8000-000000000001';
 SELECT count(*) INTO result_count FROM public.sports_results
 WHERE tenant_id='10000000-0000-4000-8000-000000000001';
 SELECT count(*) INTO wrong_member_count FROM public.sports_members
 WHERE id='10000000-0000-4000-8000-000000000030';
 SELECT count(*) INTO wrong_result_count FROM public.sports_results
 WHERE id='10000000-0000-4000-8000-000000000051';
 IF member_count<>1 OR result_count<>1 OR wrong_member_count<>0 OR wrong_result_count<>0 THEN
   RAISE EXCEPTION 'athlete RLS counts mismatch: own members %, own results %, foreign members %, foreign results %', member_count, result_count, wrong_member_count, wrong_result_count;
 END IF;
END $$;
RESET ROLE;
\echo 'Athlete linked-profile and per-athlete result RLS assertions passed.'

-- Canonical catalogue is public-read through a narrow RPC, and public inquiries
-- retain the canonical sport ID while preserving the original free-text RPC.
DO $$
DECLARE v_count integer;
BEGIN
 IF NOT has_function_privilege('anon','public.list_public_sports_catalogue()','EXECUTE')
 OR NOT has_function_privilege('anon','public.submit_sports_public_inquiry_with_catalogue(text,text,text,text,text,boolean,text,text,boolean,boolean,uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'public sport catalogue RPC grants are missing'; END IF;
 IF has_table_privilege('anon','public.sports_catalogue','SELECT') THEN
  RAISE EXCEPTION 'anonymous role must not read the canonical catalogue table directly';
 END IF;
 SELECT count(*) INTO v_count FROM public.list_public_sports_catalogue();
 IF v_count<2 THEN RAISE EXCEPTION 'public sport catalogue RPC did not return active sports'; END IF;
END $$;

SET ROLE anon;
DO $$
DECLARE v_sport_id uuid; v_inquiry_id uuid;
BEGIN
 SELECT id INTO v_sport_id FROM public.list_public_sports_catalogue() WHERE code='football';
 v_inquiry_id:=public.submit_sports_public_inquiry_with_catalogue(
  'synthetic-tenant-one','Synthetic Catalogue Applicant','فوتبال','ایلام',
  '+10000000222',false,NULL,NULL,false,true,v_sport_id
 );
 PERFORM set_config('test.sports_catalogue_inquiry_id',coalesce(v_inquiry_id::text,''),false);
 IF v_inquiry_id IS NULL THEN RAISE EXCEPTION 'public canonical inquiry submission returned no ID'; END IF;
 BEGIN
  PERFORM public.submit_sports_public_inquiry_with_catalogue(
   'synthetic-tenant-one','Synthetic Invalid Catalogue Applicant','فوتبال','ایلام',
   '+10000000223',false,NULL,NULL,false,true,'30000000-0000-4000-8000-000000000099'
  );
  RAISE EXCEPTION 'invalid canonical sport reference was accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL;
 END;
END $$;
RESET ROLE;
DO $$
DECLARE v_id uuid; v_linked_id uuid; v_sport_id uuid;
BEGIN
 v_id:=nullif(current_setting('test.sports_catalogue_inquiry_id',true),'')::uuid;
 SELECT sport_catalogue_id INTO v_linked_id FROM public.sports_public_inquiries WHERE id=v_id;
 SELECT id INTO v_sport_id FROM public.sports_catalogue WHERE code='football' AND status='active' AND kind='sport';
 IF v_id IS NULL OR v_linked_id IS DISTINCT FROM v_sport_id THEN
  RAISE EXCEPTION 'public inquiry did not persist its canonical sport reference';
 END IF;
END $$;
\echo 'Canonical public sport catalogue and inquiry-reference assertions passed.'


-- Extensible module controls: organization isolation and least-privilege grants.
do $$
declare
  v_rls boolean;
  v_policy_count integer;
begin
  select relrowsecurity into v_rls
  from pg_class c
  join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relname='sports_tenant_modules';

  if v_rls is distinct from true then
    raise exception 'sports_tenant_modules must have RLS enabled';
  end if;

  select count(*) into v_policy_count
  from pg_policies
  where schemaname='public'
    and tablename='sports_tenant_modules'
    and policyname in (
      'sports_tenant_modules_select_member',
      'sports_tenant_modules_insert_admin',
      'sports_tenant_modules_update_admin'
    );

  if v_policy_count <> 3 then
    raise exception 'expected three module-control RLS policies, found %', v_policy_count;
  end if;

  if not has_table_privilege('authenticated','public.sports_tenant_modules','SELECT')
     or not has_table_privilege('authenticated','public.sports_tenant_modules','INSERT')
     or not has_table_privilege('authenticated','public.sports_tenant_modules','UPDATE') then
    raise exception 'authenticated role is missing required module-control privileges';
  end if;

  if has_table_privilege('authenticated','public.sports_tenant_modules','DELETE')
     or has_table_privilege('anon','public.sports_tenant_modules','SELECT') then
    raise exception 'module controls must deny DELETE and anon access';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='sports_tenant_modules'
      and policyname='sports_tenant_modules_insert_admin'
      and with_check ilike '%owner%' and with_check ilike '%admin%'
      and with_check ilike '%auth.uid%'
  ) then
    raise exception 'module insert policy must enforce owner/admin and actor identity';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='sports_tenant_modules'
      and policyname='sports_tenant_modules_update_admin'
      and qual ilike '%owner%' and qual ilike '%admin%'
      and with_check ilike '%auth.uid%'
  ) then
    raise exception 'module update policy must enforce owner/admin and actor identity';
  end if;
end $$;
