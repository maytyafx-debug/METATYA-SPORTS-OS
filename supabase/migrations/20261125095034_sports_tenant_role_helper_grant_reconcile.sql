DO $$
BEGIN
 IF to_regprocedure('private.has_active_tenant_role(uuid,text[])') IS NOT NULL THEN
  EXECUTE 'REVOKE ALL ON FUNCTION private.has_active_tenant_role(uuid,text[]) FROM PUBLIC,anon';
  EXECUTE 'GRANT EXECUTE ON FUNCTION private.has_active_tenant_role(uuid,text[]) TO authenticated';
 END IF;
END $$;
