\set ON_ERROR_STOP on
BEGIN;

DO $$
DECLARE
  v_force boolean;
  v_policy_count integer;
BEGIN
  SELECT relforcerowsecurity INTO v_force
  FROM pg_class WHERE oid='public.sports_member_dues_invoices'::regclass;
  IF NOT coalesce(v_force,false) THEN
    RAISE EXCEPTION 'dues invoices must use FORCE ROW LEVEL SECURITY';
  END IF;
  SELECT count(*) INTO v_policy_count
  FROM pg_policies
  WHERE schemaname='public' AND tablename='sports_member_dues_invoices'
    AND policyname IN ('sports_member_dues_invoices_select_managers','sports_member_dues_invoices_select_linked_member');
  IF v_policy_count<>2 THEN RAISE EXCEPTION 'manager and linked-member invoice policies are required'; END IF;
  IF has_table_privilege('anon','public.sports_dues_tariffs','SELECT')
     OR has_table_privilege('anon','public.sports_member_dues_invoices','SELECT')
     OR has_table_privilege('anon','public.sports_dues_audit_events','SELECT') THEN
    RAISE EXCEPTION 'anonymous role must not read dues tables';
  END IF;
  IF has_table_privilege('authenticated','public.sports_member_dues_invoices','INSERT')
     OR has_table_privilege('authenticated','public.sports_member_dues_invoices','UPDATE')
     OR has_table_privilege('authenticated','public.sports_member_dues_invoices','DELETE')
     OR has_table_privilege('authenticated','public.sports_dues_audit_events','INSERT')
     OR has_table_privilege('authenticated','public.sports_dues_audit_events','UPDATE')
     OR has_table_privilege('authenticated','public.sports_dues_audit_events','DELETE') THEN
    RAISE EXCEPTION 'invoice mutation or audit mutation grants are too broad';
  END IF;
  IF NOT has_column_privilege('authenticated','public.sports_dues_tariffs','status','UPDATE')
     OR has_column_privilege('authenticated','public.sports_dues_tariffs','tenant_id','UPDATE')
     OR has_column_privilege('authenticated','public.sports_dues_tariffs','config_suggestion_id','UPDATE') THEN
    RAISE EXCEPTION 'tariff update grants are not least privilege';
  END IF;
  IF NOT has_function_privilege('authenticated','public.create_sports_member_dues_invoice(uuid,uuid,uuid,text,date)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.set_sports_member_dues_invoice_status(uuid,uuid,text,text,text)','EXECUTE')
     OR has_function_privilege('anon','public.create_sports_member_dues_invoice(uuid,uuid,uuid,text,date)','EXECUTE')
     OR has_function_privilege('anon','public.set_sports_member_dues_invoice_status(uuid,uuid,text,text,text)','EXECUTE') THEN
    RAISE EXCEPTION 'dues RPC privileges are incorrect';
  END IF;
  IF EXISTS (SELECT 1 FROM public.sports_dues_tariffs)
     OR EXISTS (SELECT 1 FROM public.sports_member_dues_invoices) THEN
    RAISE EXCEPTION 'dues migration must not seed tenant tariffs or invoices';
  END IF;
END;
$$;

-- Create only synthetic fixtures inside this disposable transaction. The final
-- ROLLBACK ensures no tariff, invoice, receipt or audit record survives replay.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000010',false);
DO $$
DECLARE v_tariff_id uuid;
BEGIN
  INSERT INTO public.sports_dues_tariffs(
    tenant_id,name,description,amount,currency,cadence_label,config_suggestion_id,created_by
  ) VALUES (
    '10000000-0000-4000-8000-000000000001',
    'Synthetic Dues Regression Tariff','Isolated SQL assertion',1500000,'تومان',NULL,'test:education',
    '10000000-0000-4000-8000-000000000010'
  ) RETURNING id INTO v_tariff_id;
  UPDATE public.sports_dues_tariffs SET status='active'
  WHERE id=v_tariff_id AND tenant_id='10000000-0000-4000-8000-000000000001';
  PERFORM set_config('test.dues_tariff_id',v_tariff_id::text,false);
END;
$$;
DO $$
DECLARE
  v_tariff_id uuid := current_setting('test.dues_tariff_id')::uuid;
  v_invoice_id uuid;
BEGIN
  SELECT invoice_id INTO v_invoice_id
  FROM public.create_sports_member_dues_invoice(
    '10000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000032',
    v_tariff_id,
    'Synthetic test period',NULL
  );
  IF v_invoice_id IS NULL THEN RAISE EXCEPTION 'authorized owner did not issue invoice'; END IF;
  BEGIN
    PERFORM invoice_id FROM public.set_sports_member_dues_invoice_status(
      '10000000-0000-4000-8000-000000000001',v_invoice_id,NULL::text,NULL,NULL
    );
    RAISE EXCEPTION 'null invoice action was accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  PERFORM invoice_id FROM public.set_sports_member_dues_invoice_status(
    '10000000-0000-4000-8000-000000000001',v_invoice_id,'paid','TEST-RECEIPT-5001','Synthetic receipt match'
  );
  IF NOT EXISTS (
    SELECT 1 FROM public.sports_member_dues_invoices
    WHERE id=v_invoice_id AND status='paid'
      AND receipt_reference='TEST-RECEIPT-5001' AND paid_at IS NOT NULL
  ) THEN RAISE EXCEPTION 'manual receipt status was not recorded'; END IF;
  IF (SELECT count(*) FROM public.sports_dues_audit_events
      WHERE record_id IN (v_tariff_id,v_invoice_id)) < 3 THEN
    RAISE EXCEPTION 'tariff and invoice audit history is incomplete';
  END IF;
  PERFORM set_config('test.dues_invoice_id',v_invoice_id::text,false);
END;
$$;
RESET ROLE;

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000013',false);
DO $$
DECLARE
  v_tariff_id uuid := current_setting('test.dues_tariff_id')::uuid;
  v_invoice_id uuid := current_setting('test.dues_invoice_id')::uuid;
  v_count integer;
  v_receipt text;
BEGIN
  SELECT count(*) INTO v_count FROM public.sports_member_dues_invoices;
  IF v_count<>1 THEN RAISE EXCEPTION 'linked member could not see exactly its own invoice'; END IF;
  SELECT receipt_reference INTO v_receipt FROM public.sports_member_dues_invoices WHERE id=v_invoice_id;
  IF v_receipt IS DISTINCT FROM 'TEST-RECEIPT-5001' THEN RAISE EXCEPTION 'linked member cannot see the matched receipt reference'; END IF;
  BEGIN
    INSERT INTO public.sports_member_dues_invoices(
      tenant_id,member_id,tariff_id,period_label,amount,currency
    ) VALUES (
      '10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000032',
      v_tariff_id,'Forbidden member invoice',1,'تومان'
    );
    RAISE EXCEPTION 'member inserted a dues invoice directly';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM invoice_id FROM public.create_sports_member_dues_invoice(
      '10000000-0000-4000-8000-000000000001',
      '10000000-0000-4000-8000-000000000032',
      v_tariff_id,'Forbidden member period',NULL
    );
    RAISE EXCEPTION 'member invoked manager-only invoice issuance';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$$;
RESET ROLE;

ROLLBACK;
\echo 'Dues config isolation, least-privilege grants, linked-member RLS, manual receipt and audit assertions passed.'
