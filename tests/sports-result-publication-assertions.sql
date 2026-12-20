-- Static contract assertions for controlled result publication.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='sports_results' AND column_name='status'
  ) THEN RAISE EXCEPTION 'sports_results.status missing'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='sports_results' AND column_name='void_reason'
  ) THEN RAISE EXCEPTION 'sports_results.void_reason missing'; END IF;
  IF to_regclass('public.sports_record_history') IS NULL THEN
    RAISE EXCEPTION 'sports_record_history missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid='public.sports_results'::regclass
      AND tgname='sports_results_lifecycle_audit' AND NOT tgisinternal
  ) THEN RAISE EXCEPTION 'result lifecycle audit trigger missing'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='sports_record_history'
      AND policyname='sports_record_history_select_admin'
  ) THEN RAISE EXCEPTION 'manager-only history policy missing'; END IF;
  IF has_table_privilege('authenticated','public.sports_results','UPDATE') THEN
    RAISE EXCEPTION 'broad result table updates must be revoked'; END IF;
  IF NOT has_column_privilege('authenticated','public.sports_results','is_public','UPDATE') THEN
    RAISE EXCEPTION 'controlled publication column update grant missing'; END IF;
  IF NOT has_table_privilege('authenticated','public.sports_record_history','SELECT') THEN
    RAISE EXCEPTION 'authenticated history read grant missing'; END IF;
  IF has_table_privilege('authenticated','public.sports_record_history','INSERT') THEN
    RAISE EXCEPTION 'direct history inserts must be denied'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname='get_public_sports_feed'
      AND pg_get_functiondef(p.oid) ILIKE '%r.status = ''active''%'
      AND pg_get_functiondef(p.oid) ILIKE '%e.status = ''completed''%'
  ) THEN RAISE EXCEPTION 'public feed does not filter active results and completed events'; END IF;
END $$;
