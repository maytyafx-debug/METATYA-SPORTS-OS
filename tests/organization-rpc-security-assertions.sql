\set ON_ERROR_STOP on

do $$
declare
  v_list oid;
  v_create oid;
  v_list_def text;
  v_create_def text;
begin
  v_list := to_regprocedure('public.sports_list_child_organizations(uuid)');
  v_create := to_regprocedure('public.sports_create_child_organization(uuid,text,text,text)');
  if v_list is null or v_create is null then raise exception 'organization management RPCs are missing'; end if;
  select pg_get_functiondef(v_list) into v_list_def;
  select pg_get_functiondef(v_create) into v_create_def;

  if (select prosecdef from pg_proc where oid=v_list) is not true
     or (select prosecdef from pg_proc where oid=v_create) is not true then
    raise exception 'organization RPCs must be SECURITY DEFINER';
  end if;
  if position('auth.uid()' in v_list_def)=0 or position('owner' in v_list_def)=0 or position('admin' in v_list_def)=0 then
    raise exception 'list RPC lacks authenticated owner/admin membership checks';
  end if;
  if position('auth.uid()' in v_create_def)=0 or position('owner' in v_create_def)=0 or position('admin' in v_create_def)=0 then
    raise exception 'create RPC lacks authenticated owner/admin membership checks';
  end if;
  if position('insert into public.sports_tenant_memberships' in lower(v_create_def))=0 then
    raise exception 'creator owner membership is not explicitly inserted';
  end if;
  if has_function_privilege('anon',v_list,'EXECUTE') or has_function_privilege('anon',v_create,'EXECUTE')
     or has_function_privilege('public',v_list,'EXECUTE') or has_function_privilege('public',v_create,'EXECUTE') then
    raise exception 'anonymous/public execution must be revoked';
  end if;
  if not has_function_privilege('authenticated',v_list,'EXECUTE')
     or not has_function_privilege('authenticated',v_create,'EXECUTE') then
    raise exception 'authenticated execution grants are missing';
  end if;
end;
$$;
