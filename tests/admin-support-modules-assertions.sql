\set ON_ERROR_STOP on
BEGIN;

DO $$
DECLARE v_table text; v_force boolean;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'sports_organization_units','sports_correspondence_records','sports_assets','sports_admin_record_history'
  ] LOOP
    IF to_regclass(format('public.%I',v_table)) IS NULL THEN
      RAISE EXCEPTION 'support-module table is missing: %',v_table;
    END IF;
    SELECT relforcerowsecurity INTO v_force FROM pg_class WHERE oid=format('public.%I',v_table)::regclass;
    IF NOT coalesce(v_force,false) THEN RAISE EXCEPTION 'FORCE RLS is missing on %',v_table; END IF;
    IF has_table_privilege('anon',format('public.%I',v_table),'SELECT')
       OR has_table_privilege('authenticated',format('public.%I',v_table),'DELETE') THEN
      RAISE EXCEPTION 'anonymous read or hard-delete privilege is too broad on %',v_table;
    END IF;
  END LOOP;
  IF has_table_privilege('authenticated','public.sports_admin_record_history','INSERT')
     OR has_table_privilege('authenticated','public.sports_admin_record_history','UPDATE')
     OR has_table_privilege('authenticated','public.sports_admin_record_history','DELETE')
     OR has_table_privilege('anon','public.sports_admin_record_history','SELECT') THEN
    RAISE EXCEPTION 'support-module history grants are too broad';
  END IF;
  IF has_table_privilege('authenticated','public.sports_organization_units','UPDATE')
     OR has_table_privilege('authenticated','public.sports_correspondence_records','UPDATE')
     OR has_table_privilege('authenticated','public.sports_assets','UPDATE') THEN
    RAISE EXCEPTION 'support-module updates must use column-scoped grants';
  END IF;
  IF NOT has_column_privilege('authenticated','public.sports_organization_units','status','UPDATE')
     OR has_column_privilege('authenticated','public.sports_organization_units','tenant_id','UPDATE')
     OR has_column_privilege('authenticated','public.sports_correspondence_records','tenant_id','UPDATE')
     OR has_column_privilege('authenticated','public.sports_assets','tenant_id','UPDATE') THEN
    RAISE EXCEPTION 'support-module identity/lifecycle column grants are incorrect';
  END IF;
  IF EXISTS (SELECT 1 FROM public.sports_organization_units)
     OR EXISTS (SELECT 1 FROM public.sports_correspondence_records)
     OR EXISTS (SELECT 1 FROM public.sports_assets)
     OR EXISTS (SELECT 1 FROM public.sports_admin_record_history) THEN
    RAISE EXCEPTION 'support-module migration must not seed official records';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.sports_organization_units'::regclass AND tgname='sports_organization_units_history' AND NOT tgisinternal)
     OR NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.sports_correspondence_records'::regclass AND tgname='sports_correspondence_history' AND NOT tgisinternal)
     OR NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.sports_assets'::regclass AND tgname='sports_assets_history' AND NOT tgisinternal)
     OR NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.sports_admin_record_history'::regclass AND tgname='sports_admin_record_history_immutable' AND NOT tgisinternal) THEN
    RAISE EXCEPTION 'lifecycle or immutable audit triggers are incomplete';
  END IF;
END $$;

INSERT INTO auth.users(id) VALUES ('40000000-0000-4000-8000-000000000061');
INSERT INTO public.sports_tenant_memberships(tenant_id,user_id,role,status)
VALUES ('10000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000061','staff','active');

-- Owner creates a parent and child unit, one metadata-only document, and no attachments.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000010',false);
DO $$
DECLARE v_parent uuid; v_child uuid; v_doc uuid; v_asset uuid;
BEGIN
  INSERT INTO public.sports_organization_units(tenant_id,name,unit_type)
  VALUES ('10000000-0000-4000-8000-000000000001','Synthetic Regional Unit','unit') RETURNING id INTO v_parent;
  INSERT INTO public.sports_organization_units(tenant_id,parent_unit_id,name,unit_type)
  VALUES ('10000000-0000-4000-8000-000000000001',v_parent,'Synthetic Local Unit','unit') RETURNING id INTO v_child;
  PERFORM set_config('test.admin_support_parent_id',v_parent::text,false);
  PERFORM set_config('test.admin_support_child_id',v_child::text,false);

  BEGIN
    UPDATE public.sports_organization_units SET parent_unit_id=v_child,change_reason='cycle regression'
    WHERE id=v_parent;
    RAISE EXCEPTION 'organization parent cycle was accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    UPDATE public.sports_organization_units SET status='archived',change_reason='parent archive attempt'
    WHERE id=v_parent;
    RAISE EXCEPTION 'parent with active child was archived';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  INSERT INTO public.sports_correspondence_records(tenant_id,direction,reference_number,subject,occurred_on)
  VALUES ('10000000-0000-4000-8000-000000000001','incoming','SYNTH-LETTER-001','Synthetic incoming letter','2026-01-02')
  RETURNING id INTO v_doc;
  UPDATE public.sports_correspondence_records SET status='closed',change_reason='close synthetic letter'
  WHERE id=v_doc;
  PERFORM set_config('test.admin_support_document_id',v_doc::text,false);

  INSERT INTO public.sports_assets(tenant_id,name,asset_tag,category,quantity,location_label)
  VALUES ('10000000-0000-4000-8000-000000000001','Synthetic Training Equipment','SYNTH-ASSET-001','equipment',2,'test location')
  RETURNING id INTO v_asset;
  UPDATE public.sports_assets SET description='Synthetic audited edit',change_reason='update asset notes'
  WHERE id=v_asset;
  UPDATE public.sports_assets SET status='maintenance',change_reason='maintenance check'
  WHERE id=v_asset;
  UPDATE public.sports_assets SET status='archived',change_reason='archive synthetic asset'
  WHERE id=v_asset;
  UPDATE public.sports_assets SET status='active',change_reason='restore synthetic asset'
  WHERE id=v_asset;
  PERFORM set_config('test.admin_support_asset_id',v_asset::text,false);

  IF (SELECT count(*) FROM public.sports_admin_record_history
      WHERE tenant_id='10000000-0000-4000-8000-000000000001') < 8 THEN
    RAISE EXCEPTION 'support-module create/update/status audit is incomplete';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.sports_admin_record_history
      WHERE entity_type='asset' AND record_id=v_asset AND action='archived')
     OR NOT EXISTS (SELECT 1 FROM public.sports_admin_record_history
      WHERE entity_type='asset' AND record_id=v_asset AND action='restored') THEN
    RAISE EXCEPTION 'asset archive and restore history missing';
  END IF;
  BEGIN
    UPDATE public.sports_admin_record_history SET reason='forged audit'
      WHERE entity_type='asset' AND record_id=v_asset;
    RAISE EXCEPTION 'support-module audit was mutable';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
RESET ROLE;

-- Staff may work with inventory but cannot archive it or read restricted correspondence/audit.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000061',false);
DO $$
DECLARE v_asset uuid;
BEGIN
  INSERT INTO public.sports_assets(tenant_id,name,quantity)
  VALUES ('10000000-0000-4000-8000-000000000001','Synthetic Staff Asset',1)
  RETURNING id INTO v_asset;
  PERFORM set_config('test.staff_asset_id',v_asset::text,false);
  UPDATE public.sports_assets SET description='staff may update inventory',change_reason='staff update'
    WHERE id=v_asset;
  BEGIN
    UPDATE public.sports_assets SET status='archived',change_reason='staff archive attempt'
      WHERE id=v_asset;
    RAISE EXCEPTION 'staff archived an asset';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  IF (SELECT count(*) FROM public.sports_correspondence_records) <> 0 THEN
    RAISE EXCEPTION 'staff can read manager-only correspondence';
  END IF;
  IF (SELECT count(*) FROM public.sports_admin_record_history) <> 0 THEN
    RAISE EXCEPTION 'staff can read manager-only support audit';
  END IF;
  BEGIN
    INSERT INTO public.sports_correspondence_records(tenant_id,direction,subject)
    VALUES ('10000000-0000-4000-8000-000000000001','internal','Unauthorized staff letter');
    RAISE EXCEPTION 'staff created restricted correspondence';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
RESET ROLE;

-- Another tenant's owner receives no rows from any private registry.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000020',false);
DO $$
BEGIN
  IF (SELECT count(*) FROM public.sports_organization_units) <> 0
     OR (SELECT count(*) FROM public.sports_correspondence_records) <> 0
     OR (SELECT count(*) FROM public.sports_assets) <> 0
     OR (SELECT count(*) FROM public.sports_admin_record_history) <> 0 THEN
    RAISE EXCEPTION 'cross-tenant user read support-module data';
  END IF;
END $$;
RESET ROLE;

ROLLBACK;
\echo 'Admin support module tenant RLS, least privilege, lifecycle, hierarchy and audit assertions passed.'
